/* 应用主逻辑：视图切换、渲染、场景挂载、事件绑定、控制指令 */
(function (global) {
  'use strict';
  var GH = global.GH;
  var store = GH.store;
  var charts = GH.charts;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var VIEW_NAMES = ['overview', 'env', 'control', 'analysis', 'alarm', 'decision', 'system'];
  var VIEW_TITLES = { overview: '总览驾驶舱', env: '环境监测', control: '设备控制', analysis: '数据分析', alarm: '告警中心', decision: '智能决策', system: '系统设置' };
  var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  var HIST_WIFI_KEY = 'gh_web_wifi_hist';

  var _view = 'overview';
  var _renderTimer = null;
  var _envKey = 'temp';
  var _alFilter = 'all';
  var _anRange = 6;
  var _anKey = 'temp';
  var _drag = {};
  var _paramsDirty = false;
  var _provBusy = false;
  var _sysFormFilled = false;

  var TILES = [
    { key: 'temp', name: '空气温度', unit: '℃', ico: 'ico-temp', color: '#ff9f43', digits: 1 },
    { key: 'humi', name: '空气湿度', unit: '%RH', ico: 'ico-humi', color: '#35b6ff', digits: 0 },
    { key: 'soil', name: '土壤湿度', unit: '%', ico: 'ico-soil', color: '#c58c5a', digits: 0 },
    { key: 'water', name: '水箱水位', unit: '%', ico: 'ico-water', color: '#2dd4bf', digits: 0 },
    { key: 'lux', name: '光照强度', unit: 'lx', ico: 'ico-lux', color: '#f5c542', digits: 0 },
    { key: 'aqi', name: '空气质量', unit: 'AQI', ico: 'ico-leaf', color: '#59e08a', digits: 0 }
  ];

  var HOTSPOTS = [
    { key: 'lux', label: '光照强度', unit: 'lx', ico: 'ico-lux', color: '#f5c542', x: 40, y: 22, delay: 0 },
    { key: 'temp', label: '空气温度', unit: '℃', ico: 'ico-temp', color: '#ff9f43', x: 49, y: 33, delay: .6 },
    { key: 'humi', label: '空气湿度', unit: '%', ico: 'ico-humi', color: '#35b6ff', x: 66, y: 36, delay: 1.2 },
    { key: 'water', label: '水箱水位', unit: '%', ico: 'ico-water', color: '#2dd4bf', x: 77, y: 53, delay: 1.8 },
    { key: 'soil', label: '土壤湿度', unit: '%', ico: 'ico-soil', color: '#c58c5a', x: 58, y: 62, delay: .3 },
    { key: 'air', label: '空气质量', unit: 'AQI', ico: 'ico-leaf', color: '#59e08a', x: 24, y: 44, delay: 1.5 }
  ];

  var HOT_MAP = {
    temp: ['temp', '℃', 1], humi: ['humi', '%', 0], lux: ['lux', 'lx', 0],
    water: ['water', '%', 0], soil: ['soil', '%', 0], air: ['aqi', 'AQI', 0]
  };

  var LEVEL_TEXT = { critical: '严重', major: '重要', minor: '一般', warning: '提醒', info: '提示', ok: '正常' };
  var LEVEL_ORDER = ['critical', 'major', 'minor', 'warning', 'info', 'ok'];

  // 传感器点位表（环境监测页）
  var SENSOR_ROWS = [
    { key: 'temp', point: '棚内空气温度', sensor: 'SHT30', unit: '℃', digits: 1, range: 'TEMP' },
    { key: 'humi', point: '棚内空气湿度', sensor: 'SHT30', unit: '%RH', digits: 0, range: 'HUMI' },
    { key: 'lux', point: '棚内光照强度', sensor: 'BH1750', unit: 'lx', digits: 0, range: 'LIGHT' },
    { key: 'soil', point: '种植区土壤湿度', sensor: 'YL-69', unit: '%', digits: 0, range: 'SOIL' },
    { key: 'water', point: '蓄水池水位', sensor: 'M03 水位', unit: '%', digits: 0, range: 'WATER' },
    { key: 'co2', point: '棚内 CO₂ 浓度', sensor: '空气四合一', unit: 'ppm', digits: 0, range: null },
    { key: 'tvoc', point: '棚内 TVOC', sensor: '空气四合一', unit: 'mg/m³', digits: 1, range: null },
    { key: 'hcho', point: '棚内甲醛', sensor: '空气四合一', unit: 'mg/m³', digits: 2, range: null },
    { key: 'voc', point: '棚内 VOC', sensor: '空气四合一', unit: 'mg/m³', digits: 1, range: null },
    { key: 'aqi', point: '棚内空气质量', sensor: '空气四合一', unit: 'AQI', digits: 0, range: null }
  ];

  // ---------------- 工具 ----------------
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function hexA(hex, a) {
    var h = String(hex || '#3ce69c').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function fmtNum(v, digits) {
    if (v === null || v === undefined || isNaN(v)) return '--';
    if (digits === undefined) digits = 0;
    if (digits === 0 && Math.abs(v) >= 1000) return Math.round(v).toLocaleString('en-US');
    return Number(v).toFixed(digits);
  }
  function fmtTime(ts, withSec) {
    var d = new Date(ts);
    var s = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (withSec) s += ':' + pad2(d.getSeconds());
    return s;
  }
  function fmtDateTime(ts) {
    var d = new Date(ts);
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function fmtDur(ms) {
    if (ms < 0) ms = 0;
    var m = Math.floor(ms / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟';
    var h = Math.floor(m / 60);
    if (h < 24) return h + ' 小时 ' + (m % 60) + ' 分';
    return Math.floor(h / 24) + ' 天 ' + (h % 24) + ' 小时';
  }
  function metricMeta(key) {
    for (var i = 0; i < store.METRICS.length; i++) if (store.METRICS[i].key === key) return store.METRICS[i];
    return store.METRICS[0];
  }
  function paramMeta(key) {
    for (var i = 0; i < store.PARAM_META.length; i++) if (store.PARAM_META[i].key === key) return store.PARAM_META[i];
    return null;
  }
  function samplePts(pts, maxN) {
    if (!pts || pts.length <= maxN) return pts || [];
    var step = Math.ceil(pts.length / maxN), out = [];
    for (var i = 0; i < pts.length; i += step) out.push(pts[i]);
    if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
    return out;
  }
  // 按当前数据源过滤历史点，避免演示历史与真实数据混画
  function histPoints(hours) {
    var s = store.state;
    var filter = s.demoRunning ? 'demo' : (s.lastRealAt ? 'real' : null);
    return store.rangePoints(hours, filter);
  }
  function setRangePct(el) {
    if (!el) return;
    var min = Number(el.min || 0), max = Number(el.max || 100), v = Number(el.value);
    el.style.setProperty('--p', ((v - min) / (max - min) * 100).toFixed(1) + '%');
  }

  function toast(msg, type) {
    var layer = $('#toast-layer');
    if (!layer) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    el.textContent = msg;
    layer.appendChild(el);
    while (layer.children.length > 4) layer.removeChild(layer.firstChild);
    setTimeout(function () {
      el.style.transition = 'opacity .3s, transform .3s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320);
    }, type === 'err' ? 3600 : 2400);
  }

  // ---------------- 数据源文案 ----------------
  function sourceInfo() {
    var s = store.state;
    if (s.mqttState === 'online' && s.dataSource === 'real') return { cls: 'real', text: '实时数据 · 云端在线', short: '实时数据' };
    if (s.demoRunning) return { cls: 'demo', text: '演示数据 · 未接设备', short: '演示数据' };
    if (s.mqttState === 'connecting') return { cls: 'off', text: '云端连接中…', short: '连接中' };
    if (s.mqttState === 'online') return { cls: 'off', text: '云端在线 · 等待设备数据', short: '等待数据' };
    return { cls: 'off', text: s.mqttError ? ('云端离线 · ' + s.mqttError) : '云端离线', short: '未连接' };
  }
  function mqttText(st) {
    if (st === 'online') return '已连接';
    if (st === 'connecting') return '连接中';
    return '已断开';
  }

  // ---------------- 时钟 & 顶栏 ----------------
  function tickClock() {
    var d = new Date();
    var t = $('#clock-time'), dt = $('#clock-date');
    if (t) t.textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    if (dt) dt.textContent = d.getFullYear() + '/' + pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()) + ' ' + WEEK[d.getDay()];
  }

  function renderTop() {
    var s = store.state;
    var info = sourceInfo();
    var pill = $('#src-pill');
    if (pill) {
      pill.className = 'src-pill ' + info.cls;
      $('#src-text').textContent = info.text;
    }
    var badge = $('#nav-alarm-badge');
    if (badge) {
      var a = store.alarmStats();
      if (a.active > 0) { badge.hidden = false; badge.textContent = String(a.active); }
      else badge.hidden = true;
    }
    var modeLed = $('#mode-led'), modeText = $('#mode-text');
    if (modeLed) {
      var auto = !s.status || s.status.mode === 'AUTO';
      modeLed.classList.toggle('manual', !auto);
      modeText.textContent = auto ? '自动' : '手动';
    }
  }

  // ---------------- 场景 ----------------
  function mountScene(stage) {
    var svg = GH.sceneSvg();
    var hs = HOTSPOTS.map(function (h) {
      return '<div class="hotspot" data-key="' + h.key + '" data-goto="env" style="left:' + h.x + '%;top:' + h.y + '%;--c:' + h.color + ';animation-delay:' + h.delay + 's">' +
        '<div class="hs-label"><svg class="ico"><use href="#' + h.ico + '"/></svg>' + h.label + '</div>' +
        '<div class="hs-val">--<i>' + h.unit + '</i></div>' +
        '<span class="hs-pin"></span></div>';
    }).join('');
    stage.innerHTML =
      '<div class="scene-plane">' + svg +
        '<div class="heat-layer"></div>' +
        '<div class="hotspots">' + hs + '</div>' +
      '</div>' +
      '<div class="scene-hud"><div class="hud-title">温室数字孪生</div><div class="hud-sub"><span class="pulse-dot"></span>智慧大棚 · 实时态势</div></div>' +
      '<div class="scene-tools">' +
        '<button class="tool-btn" data-scene-act="tilt" title="切换 3D 视角">3D</button>' +
        '<button class="tool-btn" data-scene-act="heat" title="热力图层">热力</button>' +
        '<button class="tool-btn on" data-scene-act="labels" title="传感器标注">标注</button>' +
        '<button class="tool-btn" data-scene-act="full" title="全屏场景">全屏</button>' +
      '</div>' +
      '<div class="scene-foot"><div class="scene-legend"></div><div class="scene-src">--</div></div>';
    layoutPlane(stage);
  }

  function layoutPlane(stage) {
    var plane = stage.querySelector('.scene-plane');
    if (!plane) return;
    var w = stage.clientWidth, h = stage.clientHeight;
    if (w < 10 || h < 10) return;
    var s = Math.min(w / 1005, h / 622);
    plane.style.width = Math.floor(1000 * s) + 'px';
    plane.style.height = Math.floor(620 * s) + 'px';
  }
  function layoutAllPlanes() {
    $$('.scene-stage').forEach(layoutPlane);
  }

  function updateScenes(st) {
    if (!st) return;
    GH.sceneUpdate(st);
    // hotspots 数值
    $$('.hotspot').forEach(function (h) {
      var k = h.dataset.key, m = HOT_MAP[k];
      if (!m) return;
      var v = st[m[0]];
      var valEl = h.querySelector('.hs-val');
      if (valEl) valEl.innerHTML = fmtNum(v, m[2]) + '<i>' + m[1] + '</i>';
    });
    // 图例
    var items = [
      ['pump', '水泵', '#35c9e8', !!st.pump, ''],
      ['fan', '风扇', '#3ce69c', !!st.fan, ''],
      ['heat', '加热棒', '#ff9f43', !!st.heat, ''],
      ['light', '补光灯', '#f5b942', !!st.light, st.light ? ' ' + (st.lbri || 0) + '%' : ''],
      ['curtain', '卷帘', '#a78bfa', (st.curtain || 0) > 0, ' ' + (st.curtain || 0) + '%']
    ];
    var lg = items.map(function (it) {
      return '<span class="lg-item' + (it[3] ? ' on' : '') + '" style="--c:' + it[2] + '"><span class="lg-dot"></span>' + it[1] + it[4] + '</span>';
    }).join('');
    lg += '<span class="lg-item' + (st.mode === 'AUTO' ? ' on' : '') + '" style="--c:#3ce69c"><span class="lg-dot"></span>' + (st.mode === 'AUTO' ? '自动模式' : '手动模式') + '</span>';
    var srcText = (store.state.dataSource === 'demo' ? '演示数据' : '实时数据') + ' · ' + fmtTime(store.state.lastStatusAt, true);
    $$('.scene-stage').forEach(function (stage) {
      var l = stage.querySelector('.scene-legend');
      if (l) l.innerHTML = lg;
      var sc = stage.querySelector('.scene-src');
      if (sc) sc.textContent = srcText;
    });
  }

  // ---------------- 总览 ----------------
  function buildTiles() {
    var grid = $('#ov-sensor-grid');
    if (!grid) return;
    grid.innerHTML = TILES.map(function (t) {
      return '<div class="sensor-tile" data-key="' + t.key + '" style="--c:' + t.color + '">' +
        '<div class="st-head"><svg class="ico"><use href="#' + t.ico + '"/></svg>' + t.name + '</div>' +
        '<div class="st-val"><b>--</b><i>' + t.unit + '</i></div>' +
        '<div class="st-spark"></div><span class="st-state"></span></div>';
    }).join('');
  }

  function metricWarn(key, st) {
    if (!st) return false;
    var P = store.state.params;
    var v = st[key];
    if (v === null || v === undefined) return false;
    if (key === 'temp') return v > P.TEMP_HI || v < P.TEMP_LO;
    if (key === 'humi') return v > P.HUMI_HI || v < P.HUMI_LO;
    if (key === 'soil') return v > P.SOIL_HI || v < P.SOIL_LO;
    if (key === 'water') return v > P.WATER_HI || v < P.WATER_LO;
    if (key === 'lux') return v > P.LIGHT_HI || v < P.LIGHT_LO;
    if (key === 'aqi') return v > 100 || (st.co2 !== null && st.co2 !== undefined && st.co2 > 1500);
    return false;
  }

  function sparkSvg(key, color) {
    var h = histPoints(24), arr = [];
    for (var i = Math.max(0, h.length - 36); i < h.length; i++) {
      var v = h[i][key];
      if (v !== null && v !== undefined && !isNaN(v)) arr.push(Number(v));
    }
    if (arr.length < 2) return '<svg viewBox="0 0 100 24" preserveAspectRatio="none"></svg>';
    var min = Math.min.apply(null, arr), max = Math.max.apply(null, arr);
    if (max - min < 1e-6) { max += 1; min -= 1; }
    var n = arr.length, d = '';
    for (var j = 0; j < n; j++) {
      var x = (j / (n - 1)) * 100;
      var y = 21 - ((arr[j] - min) / (max - min)) * 18;
      d += (j ? ' L ' : 'M ') + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    return '<svg viewBox="0 0 100 24" preserveAspectRatio="none">' +
      '<path d="' + d + ' L 100 24 L 0 24 Z" fill="' + hexA(color, .15) + '"/>' +
      '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  }

  function renderSensorTiles(st) {
    TILES.forEach(function (t) {
      var el = $('.sensor-tile[data-key="' + t.key + '"]');
      if (!el) return;
      var v = st ? st[t.key] : null;
      var val = el.querySelector('.st-val b');
      if (val) val.textContent = fmtNum(v, t.digits);
      var sp = el.querySelector('.st-spark');
      if (sp) sp.innerHTML = sparkSvg(t.key, t.color);
      el.classList.toggle('warn', metricWarn(t.key, st));
      el.classList.toggle('off', v === null || v === undefined);
    });
  }

  function alarmItemHtml(a, compact) {
    var lv = a.level || 'minor';
    if (compact) {
      var cleared = a.status !== 'active';
      return '<div class="alarm-item ' + lv + '">' +
        '<div class="ai-top"><span class="ai-title">' + esc(a.title) + '</span><span class="ai-level">' + (cleared ? '已恢复' : (LEVEL_TEXT[lv] || '告警')) + '</span></div>' +
        '<div class="ai-sub"><span>' + (cleared ? '触发值 ' : '当前 ') + '<b>' + fmtNum(a.value, 1) + ' ' + esc(a.unit || '') + '</b> · 阈值 ' + fmtNum(a.limit, 1) + '</span><em>' + fmtTime(a.firstAt) + '</em></div>' +
        '</div>';
    }
    return '<div class="al-full ' + lv + '">' +
      '<div class="af-top"><b>' + esc(a.title) + '</b><span class="ai-level">' + (LEVEL_TEXT[lv] || '告警') + '</span>' +
      '<span class="af-time">' + (a.status === 'active' ? '已持续 ' + fmtDur(Date.now() - a.firstAt) : fmtDur((a.clearedAt || a.lastAt) - a.firstAt) + ' 后恢复') + '</span></div>' +
      '<div class="af-mid"><span>当前值 <b>' + fmtNum(a.value, 1) + ' ' + esc(a.unit || '') + '</b></span><span>阈值 <i>' + fmtNum(a.limit, 1) + ' ' + esc(a.unit || '') + '</i></span><span>触发时间 <i>' + fmtDateTime(a.firstAt) + '</i></span></div>' +
      '<div class="af-advice">' + esc(a.text || '') + '</div>' +
      '<div class="af-act">' +
        (a.action ? '<button class="btn small primary" data-act="exec-cmd" data-cmd="' + esc(a.action.cmd) + '">' + esc(a.action.label) + '</button>' : '') +
        (a.status === 'active' ? '<button class="btn small" data-act="alarm-ack" data-id="' + esc(a.id) + '">标记已处理</button>' : '') +
      '</div></div>';
  }

  function renderOverview(st) {
    // 统计卡
    var sensorCount = 0;
    if (st) {
      ['temp', 'humi', 'lux', 'tvoc', 'co2', 'hcho', 'voc', 'aqi', 'soil', 'water'].forEach(function (k) {
        if (st[k] !== null && st[k] !== undefined) sensorCount++;
      });
    }
    var actCount = st ? (st.pump ? 1 : 0) + (st.fan ? 1 : 0) + (st.heat ? 1 : 0) + (st.light ? 1 : 0) : 0;
    var aStats = store.alarmStats();
    var suit = store.suitability(st);
    var setTxt = function (id, v) { var el = $('#' + id); if (el) el.textContent = v; };
    setTxt('ov-sensor-count', sensorCount);
    setTxt('ov-actuator-count', actCount);
    setTxt('ov-alarm-count', aStats.today);
    setTxt('ov-score', st ? suit.total : '--');
    setTxt('ov-status-time', store.state.lastStatusAt ? '更新 ' + fmtTime(store.state.lastStatusAt, true) : '等待数据');

    renderSensorTiles(st);

    // 快捷控制
    ['pump', 'fan', 'heat', 'light'].forEach(function (dev) {
      var on = !!(st && st[dev]);
      var sw = $('#ov-sw-' + dev);
      if (sw) sw.classList.toggle('on', on);
      var sEl = $('#ov-state-' + dev);
      if (sEl) {
        sEl.textContent = on ? (dev === 'light' ? '亮 ' + (st.lbri || 0) + '%' : '运行') : '停止';
        sEl.classList.toggle('on', on);
      }
    });
    var modeTag = $('#ov-mode-tag');
    if (modeTag) {
      modeTag.textContent = st ? (st.mode === 'AUTO' ? '自动模式' : '手动模式') : '--';
      modeTag.className = 'tag' + (st && st.mode === 'MANUAL' ? ' warn' : '');
    }
    // 滑块同步（未拖动时）
    var bri = st ? (st.light ? Math.max(2, st.lbri || 50) : 2) : 2;
    var cur = st ? Math.max(0, Math.min(100, st.curtain || 0)) : 0;
    if (_drag.bri === undefined) {
      var bEl = $('#ov-bri');
      if (bEl) { bEl.value = bri; setRangePct(bEl); }
      setTxt('ov-bri-val', bri + '%');
    }
    if (_drag.curtain === undefined) {
      var cEl = $('#ov-curtain');
      if (cEl) { cEl.value = cur; setRangePct(cEl); }
      setTxt('ov-curtain-val', cur + '%');
    }

    // 告警（活动优先，其次最近恢复）
    var alarms = store.state.alarms || [];
    var active = alarms.filter(function (a) { return a.status === 'active'; });
    var list = active.slice(0, 4);
    if (list.length < 4) {
      var clearedList = alarms.filter(function (a) { return a.status !== 'active'; }).slice(0, 4 - list.length);
      list = list.concat(clearedList);
    }
    var alBox = $('#ov-alarm-list');
    if (alBox) {
      alBox.innerHTML = list.length ? list.map(function (a) { return alarmItemHtml(a, true); }).join('')
        : '<div class="empty-box"><svg class="ico"><use href="#ico-check"/></svg>当前无告警，环境运行正常</div>';
    }

    // 决策建议
    var dec = store.decide(st);
    var decBox = $('#ov-decide-list');
    if (decBox) {
      decBox.innerHTML = dec.slice(0, 2).map(function (d) {
        return '<div class="decide-item" style="--lv:' + levelColor(d.level) + '">' +
          '<span class="di-ico"><svg class="ico"><use href="#' + levelIcon(d.level) + '"/></svg></span>' +
          '<div><div class="di-title">' + esc(d.title) + '</div><div class="di-text">' + esc(d.text) + '</div></div></div>';
      }).join('');
    }

    // 日志
    var logs = store.state.logs || [];
    var logBox = $('#ov-log-list');
    if (logBox) logBox.innerHTML = logs.slice(0, 8).map(logRowHtml).join('') || '<div class="empty-box">暂无指令记录</div>';
    setTxt('ov-log-count', logs.length + ' 条');

    // 图表
    var pts2h = samplePts(histPoints(2), 140);
    charts.trendTempHumi($('#chart-trend'), pts2h, store.state.params);
    var pts24 = histPoints(24);
    charts.luxBar($('#chart-lux'), samplePts(pts24, 300), store.state.params);
    charts.airRadar($('#chart-air-radar'), st, { compact: true });
    charts.runtimeDonut($('#chart-runtime'), pts24);
  }

  function logRowHtml(l) {
    var dir = l.dir === 'tx' ? 'TX' : l.dir === 'rx' ? 'RX' : 'SYS';
    return '<div class="log-row"><span class="log-time">' + fmtTime(l.t, true) + '</span>' +
      '<span class="log-dir ' + l.dir + '">' + dir + '</span><span class="log-text">' + esc(l.text) + '</span></div>';
  }

  function levelColor(lv) {
    return { critical: '#ff5c73', major: '#f5b942', warning: '#ffb347', info: '#35c9e8', ok: '#3ce69c', minor: '#35c9e8' }[lv] || '#3ce69c';
  }
  function levelIcon(lv) {
    if (lv === 'ok') return 'ico-check';
    if (lv === 'info') return 'ico-bulb';
    if (lv === 'critical' || lv === 'major' || lv === 'warning') return 'ico-alert';
    return 'ico-bell';
  }

  // ---------------- 环境监测 ----------------
  function renderEnv(st) {
    var meta = metricMeta(_envKey);
    var pts = samplePts(histPoints(6), 220);
    // KPIs
    var kpi = $('#env-kpis');
    if (kpi) {
      var stat = store.metricStats(_envKey, pts);
      var cur = st ? st[_envKey] : null;
      var cell = function (label, val) {
        return '<div class="env-kpi"><span>' + label + '</span><b>' + fmtNum(val, meta.digits) + '<i>' + meta.unit + '</i></b></div>';
      };
      kpi.innerHTML = cell('当前值', cur) + cell('平均值', stat.avg) + cell('最大值', stat.max) + cell('最小值', stat.min);
    }
    charts.envMain($('#chart-env-main'), pts, _envKey, meta, store.state.params);
    charts.airGauges($('#chart-air-gauges'), st);
    charts.airRadar($('#chart-env-radar'), st);
    charts.sensorHealth($('#chart-sensor-health'), st);

    // 传感器表
    var tbody = $('#env-sensor-table');
    if (tbody) {
      var P = store.state.params;
      tbody.innerHTML = SENSOR_ROWS.map(function (r) {
        var v = st ? st[r.key] : null;
        var has = v !== null && v !== undefined;
        var warn = metricWarn(r.key, st);
        var rangeTxt = '—';
        if (r.range) rangeTxt = P[r.range + '_LO'] + ' ~ ' + P[r.range + '_HI'] + ' ' + r.unit;
        if (r.key === 'aqi') rangeTxt = '0 ~ 100 AQI';
        if (r.key === 'co2') rangeTxt = '≤ 1500 ppm';
        return '<tr><td>' + r.point + '</td><td>' + r.sensor + '</td>' +
          '<td class="num">' + fmtNum(v, r.digits) + ' <span style="color:var(--muted);font-weight:400">' + r.unit + '</span></td>' +
          '<td><span class="mini-tag ' + (!has ? 'off' : warn ? 'warn' : '') + '">' + (!has ? '无数据' : warn ? '越限' : '正常') + '</span></td>' +
          '<td class="num" style="font-weight:400;color:var(--text-2)">' + rangeTxt + '</td></tr>';
      }).join('');
    }

    // 对比条
    var cmp = $('#env-compare');
    if (cmp) {
      var soil = st ? st.soil : null, water = st ? st.water : null;
      var bar = function (name, val, color, lo, hi) {
        var pct = val === null || val === undefined ? 0 : Math.max(0, Math.min(100, val));
        return '<div class="cbar-item"><div class="cb-head"><span>' + name + ' <em>阈值 ' + lo + ' ~ ' + hi + '%</em></span><b>' + fmtNum(val, 0) + '%</b></div>' +
          '<div class="cbar-track"><div class="cbar-fill" style="width:' + pct + '%;--c:' + color + '"></div></div></div>';
      };
      cmp.innerHTML = bar('土壤湿度', soil, '#c58c5a', store.state.params.SOIL_LO, store.state.params.SOIL_HI) +
        bar('水箱水位', water, '#2dd4bf', store.state.params.WATER_LO, store.state.params.WATER_HI);
    }
  }

  // ---------------- 设备控制 ----------------
  var DEV_CARDS = [
    { key: 'pump', name: '水泵', sub: 'P2.0 · 灌溉供水', ico: 'ico-pump', color: '#35c9e8' },
    { key: 'fan', name: '风扇', sub: 'P2.1 · 通风降温', ico: 'ico-fan', color: '#3ce69c' },
    { key: 'heat', name: '加热棒', sub: 'P2.2 · 加温保温', ico: 'ico-heat', color: '#ff9f43' },
    { key: 'light', name: '补光灯', sub: 'P2.3 · 手动/光控调光', ico: 'ico-lamp', color: '#f5b942' },
    { key: 'curtain', name: '遮阳卷帘', sub: 'P2.6 · 舵机 0-180°', ico: 'ico-curtain', color: '#a78bfa' },
    { key: 'alarm', name: '声光报警', sub: '水位越限报警', ico: 'ico-bell', color: '#ff5c73', readonly: true }
  ];

  function buildDeviceCards() {
    var box = $('#ctrl-device-cards');
    if (!box) return;
    box.innerHTML = DEV_CARDS.map(function (d) {
      return '<div class="dev-card" data-card="' + d.key + '" style="--c:' + d.color + '">' +
        '<div class="dc-top"><div class="dc-ico"><svg class="ico"><use href="#' + d.ico + '"/></svg></div>' +
        '<div><div class="dc-name">' + d.name + '</div><div class="dc-sub">' + d.sub + '</div></div></div>' +
        (d.readonly
          ? '<div class="dc-bottom"><span class="dc-state">正常</span><span class="mini-tag off" data-role="ro-tag">未报警</span></div>'
          : '<div class="dc-bottom"><span class="dc-state">停止</span><div class="switch" data-act="toggle" data-dev="' + d.key + '"></div></div>') +
        '</div>';
    }).join('');
  }

  function renderControl(st) {
    var s = store.state;
    var info = sourceInfo();
    var setTxt = function (id, v) { var el = $('#' + id); if (el) el.textContent = v; };
    setTxt('ctrl-mqtt-text', mqttText(s.mqttState) + ' · ' + s.cfg.host + ':' + s.cfg.port);
    setTxt('ctrl-source-text', info.short);
    setTxt('ctrl-fw-text', s.fw || '未知');
    var lt = $('#ctrl-link-tag');
    if (lt) { lt.textContent = s.demoRunning ? '演示模式' : (s.mqttState === 'online' ? '云端在线' : '离线'); lt.className = 'tag' + (s.demoRunning ? ' warn' : (s.mqttState === 'online' ? '' : ' off')); }
    var auto = st && st.mode === 'AUTO';
    var ma = $('#ctrl-mode-auto'), mm = $('#ctrl-mode-manual');
    if (ma) ma.classList.toggle('active', auto);
    if (mm) mm.classList.toggle('active', !!st && !auto);

    // 设备卡状态
    DEV_CARDS.forEach(function (d) {
      var card = $('.dev-card[data-card="' + d.key + '"]');
      if (!card) return;
      if (d.key === 'alarm') {
        var onA = !!(st && st.alarm);
        card.classList.toggle('on', onA);
        var stEl = card.querySelector('.dc-state');
        if (stEl) stEl.textContent = onA ? '报警中' : '正常';
        var tag = card.querySelector('[data-role="ro-tag"]');
        if (tag) { tag.textContent = onA ? '水位越限' : '未报警'; tag.className = 'mini-tag ' + (onA ? 'warn' : 'off'); }
        return;
      }
      var on = false, stateTxt = '停止';
      if (st) {
        if (d.key === 'curtain') { on = (st.curtain || 0) > 0; stateTxt = '开度 ' + (st.curtain || 0) + '%'; }
        else if (d.key === 'light') { on = !!st.light; stateTxt = on ? '亮 ' + (st.lbri || 0) + '%' : '停止'; }
        else { on = !!st[d.key]; stateTxt = on ? '运行中' : '停止'; }
      }
      card.classList.toggle('on', on);
      var sEl = card.querySelector('.dc-state');
      if (sEl) sEl.textContent = stateTxt;
      var sw = card.querySelector('.switch');
      if (sw) sw.classList.toggle('on', on);
    });

    // 滑块
    var bri = st ? (st.light ? Math.max(2, st.lbri || 50) : 2) : 2;
    var cur = st ? Math.max(0, Math.min(100, st.curtain || 0)) : 0;
    if (_drag.bri === undefined) {
      var bEl = $('#ctrl-bri');
      if (bEl) { bEl.value = bri; setRangePct(bEl); }
      setTxt('ctrl-bri-val', bri + '%');
    }
    if (_drag.curtain === undefined) {
      var cEl = $('#ctrl-curtain');
      if (cEl) { cEl.value = cur; setRangePct(cEl); }
      setTxt('ctrl-curtain-val', cur + '%');
    }

    // 日志
    var logs = store.state.logs || [];
    var logBox = $('#ctrl-log-list');
    if (logBox) logBox.innerHTML = logs.slice(0, 40).map(logRowHtml).join('') || '<div class="empty-box">暂无指令记录</div>';
    setTxt('ctrl-log-count', logs.length + ' 条');
  }

  function buildParamGrid() {
    var box = $('#ctrl-param-grid');
    if (!box) return;
    box.innerHTML = store.PARAM_META.map(function (p) {
      return '<div class="param-item" data-p="' + p.key + '">' +
        '<span class="pi-name">' + p.label + '<em>' + p.group + '</em></span>' +
        '<div class="pi-ctl"><input type="number" inputmode="decimal" data-param="' + p.key + '" min="' + p.min + '" max="' + p.max + '" step="1" />' +
        '<span class="pi-unit">' + p.unit + '</span></div></div>';
    }).join('');
    fillParams();
  }

  function fillParams() {
    var P = store.state.params;
    $$('#ctrl-param-grid input[data-param]').forEach(function (inp) {
      var k = inp.dataset.param;
      if (document.activeElement === inp) return;
      inp.value = P[k] === undefined ? '' : P[k];
    });
    _paramsDirty = false;
  }

  function collectParams() {
    var out = {};
    $$('#ctrl-param-grid input[data-param]').forEach(function (inp) {
      var k = inp.dataset.param;
      var v = Number(inp.value);
      out[k] = isNaN(v) ? null : v;
    });
    return out;
  }

  // ---------------- 数据分析 ----------------
  function renderAnalysis(st) {
    var meta = metricMeta(_anKey);
    var pts = samplePts(histPoints(_anRange), 260);
    var setTxt = function (id, v) { var el = $('#' + id); if (el) el.textContent = v; };
    setTxt('an-metric-name', meta.label);
    setTxt('an-unit', meta.unit);
    setTxt('an-hist-name', meta.label);
    var rangeTxt = _anRange === 0 ? '全部历史' : '近 ' + (_anRange >= 24 ? (_anRange / 24) + ' 天' : _anRange + ' 小时');
    setTxt('an-range-text', rangeTxt + ' · 样本 ' + pts.length);

    // 统计摘要
    var stat = store.metricStats(_anKey, pts);
    var cur = st ? st[_anKey] : null;
    var grid = $('#an-stat-grid');
    if (grid) {
      var cell = function (cls, label, val) {
        return '<div class="an-stat ' + cls + '"><span>' + label + '</span><b>' + fmtNum(val, meta.digits) + '<i>' + meta.unit + '</i></b></div>';
      };
      grid.innerHTML = cell('hi', '最大值', stat.max) + cell('lo', '最小值', stat.min) +
        cell('avg', '平均值', stat.avg) + cell('', '当前值', cur);
    }
    var note = $('#an-note');
    if (note) note.textContent = '样本 ' + pts.length + ' 条 · 统计含本地累积历史' + (store.state.dataSource === 'demo' ? '（演示数据）' : '') + ' · 最新 ' + (store.state.lastStatusAt ? fmtTime(store.state.lastStatusAt, true) : '--');

    charts.analysisMain($('#chart-an-main'), pts, _anKey, meta, store.state.params);
    var ptsAll = samplePts(histPoints(_anRange), 400);
    charts.analysisMix($('#chart-an-mix'), ptsAll);
    charts.analysisHist($('#chart-an-hist'), pts, _anKey, meta);
    charts.suitRadar($('#chart-an-radar'), store.suitability(st));
    charts.analysisAir($('#chart-an-air'), pts);
  }

  // ---------------- 告警中心 ----------------
  function renderAlarm() {
    var s = store.state;
    var alarms = s.alarms || [];
    var stats = store.alarmStats();
    var setTxt = function (id, v) { var el = $('#' + id); if (el) el.textContent = v; };
    setTxt('al-active', stats.active);
    setTxt('al-today', stats.today);
    setTxt('al-critical', stats.critical);
    setTxt('al-cleared', stats.clearedToday);

    var activeList = alarms.filter(function (a) { return a.status === 'active'; });
    activeList.sort(function (a, b) { return b.firstAt - a.firstAt; });
    var box = $('#al-active-list');
    if (box) {
      box.innerHTML = activeList.length
        ? activeList.map(function (a) { return alarmItemHtml(a, false); }).join('')
        : '<div class="empty-box"><svg class="ico"><use href="#ico-check"/></svg>当前没有活动告警<br/>环境指标均处于阈值范围内</div>';
    }

    // 历史表格
    var rows = alarms.slice().sort(function (a, b) { return b.firstAt - a.firstAt; });
    if (_alFilter !== 'all') rows = rows.filter(function (a) { return a.level === _alFilter; });
    var body = $('#al-history-body');
    if (body) {
      body.innerHTML = rows.length ? rows.map(function (a) {
        var lv = a.level || 'minor';
        return '<tr><td class="num" style="font-weight:400;color:var(--text-2)">' + fmtDateTime(a.firstAt) + '</td>' +
          '<td>' + esc(a.title) + '</td>' +
          '<td><span class="mini-tag ' + (lv === 'critical' ? 'warn' : lv === 'major' ? 'amber' : 'cyan') + '">' + (LEVEL_TEXT[lv] || '告警') + '</span></td>' +
          '<td class="num">' + fmtNum(a.value, 1) + ' <span style="color:var(--muted);font-weight:400">/ ' + fmtNum(a.limit, 1) + ' ' + esc(a.unit || '') + '</span></td>' +
          '<td>' + (a.status === 'active' ? '<span class="mini-tag warn">活动</span>' : '<span class="mini-tag">已恢复</span>') + '</td></tr>';
      }).join('') : '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:22px 8px">暂无告警记录</td></tr>';
    }
    setTxt('al-history-count', '共 ' + rows.length + ' 条' + (_alFilter !== 'all' ? '（已筛选）' : ''));

    charts.alarmLevelDonut($('#chart-alarm-donut'), alarms);
    charts.alarmTypeBar($('#chart-alarm-type'), alarms);
    charts.alarmTrendBar($('#chart-alarm-trend'), alarms);
  }

  // ---------------- 智能决策 ----------------
  function renderDecision(st) {
    var suit = store.suitability(st);
    var grade = suit.total >= 85 ? '优' : suit.total >= 70 ? '良' : suit.total >= 55 ? '中' : '差';
    var gradeCls = suit.total >= 85 ? '' : suit.total >= 70 ? ' warn' : ' red';
    var setTxt = function (id, v) { var el = $('#' + id); if (el) el.textContent = v; };
    var ge = $('#dec-grade');
    if (ge) { ge.textContent = '等级 ' + grade; ge.className = 'tag' + gradeCls; }
    setTxt('dec-score-tip', st
      ? '综合评分 ' + suit.total + ' 分（' + grade + '）。评分按温度、湿度、土壤、光照、水位、空气六项与理想区间的偏差加权计算，供环境调控参考。'
      : '暂无环境数据。连接设备或开启演示数据后自动评估。');
    charts.suitGauge($('#chart-suit-gauge'), st ? suit.total : 0);
    charts.suitRadar($('#chart-suit-radar'), suit);

    // 分项评分
    var itemsBox = $('#dec-score-items');
    if (itemsBox) {
      itemsBox.innerHTML = suit.items.map(function (it) {
        var c = it.score >= 80 ? '#3ce69c' : it.score >= 60 ? '#f5b942' : '#ff5c73';
        return '<div class="score-item"><div class="si-head"><span>' + it.label + ' <em style="font-style:normal;color:var(--muted)">' + fmtNum(it.value, 1) + ' ' + it.unit + '</em></span><b>' + it.score + '<em>分</em></b></div>' +
          '<div class="si-track"><div class="si-fill" style="width:' + it.score + '%;--c:' + c + '"></div></div></div>';
      }).join('');
    }

    // 决策列表
    var dec = store.decide(st);
    // 告警较少时补充数据洞察，避免面板空白
    if (st && dec.length < 3) {
      var p6 = histPoints(6);
      var p24 = histPoints(24);
      if (p6.length >= 2) {
        var a = p6[0], b = p6[p6.length - 1];
        var spanH = Math.max(0.1, (b.t - a.t) / 3600000);
        var spanTxt = spanH >= 1 ? ('近 ' + (Math.round(spanH * 10) / 10) + ' 小时')
          : ('近 ' + Math.max(1, Math.round(spanH * 60)) + ' 分钟');
        var dt = st.temp - a.temp;
        dec.push({
          level: 'info', title: '温度趋势', action: null, value: null, limit: null,
          text: spanTxt + '温度' + (dt >= 0 ? '上升 ' : '下降 ') + Math.abs(dt).toFixed(1) + '℃（' + fmtNum(a.temp, 1) + ' → ' + fmtNum(st.temp, 1) + '℃），' +
            (dt > 3 ? '昼夜温差偏大，注意夜间保温与中午通风的衔接。' : '变化平缓，处于可控范围。')
        });
        var ds = st.soil - a.soil;
        dec.push({
          level: 'info', title: '土壤含水趋势', action: null, value: null, limit: null,
          text: spanTxt + '土壤湿度' + (ds >= 0 ? '上升 ' : '下降 ') + Math.abs(ds).toFixed(1) + '%（' + fmtNum(a.soil, 1) + '% → ' + fmtNum(st.soil, 1) + '%），' +
            (ds < -3 ? '水分消耗较快，建议关注灌溉计划。' : ds > 15 ? '含水快速上升，可能正在灌溉，注意不要过湿。' : '含水稳定，无需额外灌溉。')
        });
      }
      var cnt = { pump: 0, fan: 0, heat: 0, light: 0 };
      for (var ci = 1; ci < p24.length; ci++) {
        if (!p24[ci - 1].pump && p24[ci].pump) cnt.pump++;
        if (!p24[ci - 1].fan && p24[ci].fan) cnt.fan++;
        if (!p24[ci - 1].heat && p24[ci].heat) cnt.heat++;
        if (!p24[ci - 1].light && p24[ci].light) cnt.light++;
      }
      dec.push({
        level: 'info', title: '今日执行器动作', action: null, value: null, limit: null,
        text: '按近 24 小时采样统计：水泵启动 ' + cnt.pump + ' 次、风扇 ' + cnt.fan + ' 次、加热 ' + cnt.heat + ' 次、补光 ' + cnt.light + ' 次，' +
          (cnt.pump + cnt.fan + cnt.heat + cnt.light === 0 ? '系统处于静默稳态。' : '动作频次正常，未出现频繁启停。')
      });
    }
    setTxt('dec-count', dec.length + ' 条');
    var list = $('#dec-list');
    if (list) {
      list.innerHTML = dec.map(function (d) {
        var lv = d.level;
        return '<div class="dec-card ' + lv + '">' +
          '<div class="dc-head"><span class="ai-level">' + (LEVEL_TEXT[lv] || '建议') + '</span><b>' + esc(d.title) + '</b>' +
          (d.value !== null && d.value !== undefined ? '<span class="dc-val">' + fmtNum(d.value, 1) + ' / 阈值 ' + fmtNum(d.limit, 1) + '</span>' : '') + '</div>' +
          '<div class="dc-text">' + esc(d.text) + '</div>' +
          (d.action ? '<div class="dc-act"><button class="btn small primary" data-act="exec-cmd" data-cmd="' + esc(d.action.cmd) + '">' + esc(d.action.label) + '</button></div>' : '') +
          '</div>';
      }).join('');
    }

    // 策略说明
    var P = store.state.params;
    var strat = $('#dec-strategy');
    if (strat) {
      var rows = [
        ['温度高于 ' + P.TEMP_HI + '℃', '开启风扇降温，可配合卷帘遮阳', 'FAN,1'],
        ['温度低于 ' + P.TEMP_LO + '℃', '开启加热棒保温', 'HEAT,1'],
        ['加热棒低于 ' + P.HEAT_LO + '℃', '自动加热启动；高于 ' + P.HEAT_HI + '℃ 停止', '—'],
        ['土壤湿度低于 ' + P.SOIL_LO + '%', '开启水泵灌溉', 'PUMP,1'],
        ['湿度高于 ' + P.HUMI_HI + '%', '开启风扇通风除湿', 'FAN,1'],
        ['光照低于 ' + P.LIGHT_LO + ' lx', '开启补光灯（约 80% 亮度）', 'LIGHT,80'],
        ['光照高于 ' + P.LIGHT_HI + ' lx', '展开遮阳卷帘', 'CURTAIN,100'],
        ['水位高于 ' + P.WATER_HI + '% 或低于 ' + P.WATER_LO + '%', '声光报警提醒（蜂鸣器 + 指示灯）', '—']
      ];
      strat.innerHTML = rows.map(function (r) {
        return '<div class="strategy-item"><span class="s-ico"><svg class="ico"><use href="#ico-link"/></svg></span>' +
          '<div><b>' + r[0] + '</b> → ' + r[1] + (r[2] !== '—' ? ' <code>' + r[2] + '</code>' : '') + '</div></div>';
      }).join('');
    }
  }

  // ---------------- 系统设置 ----------------
  function fillSystemForm(force) {
    if (_sysFormFilled && !force) return;
    _sysFormFilled = true;
    var c = store.state.cfg;
    var set = function (id, v) { var el = $('#' + id); if (el) el.value = v === undefined || v === null ? '' : v; };
    set('sys-host', c.host); set('sys-port', c.port); set('sys-path', c.path);
    set('sys-user', c.username); set('sys-pass', c.password);
    set('sys-topic-cmd', c.topicCmd); set('sys-topic-status', c.topicStatus); set('sys-topic-reply', c.topicReply);
    var ssid = $('#sys-ssid');
    if (ssid && !ssid.value) ssid.value = store.state.wifiSsid && store.state.wifiSsid !== 'abcd' ? store.state.wifiSsid : '';
  }

  function renderSystem() {
    var s = store.state;
    var setTxt = function (id, v) { var el = $('#' + id); if (el) el.textContent = v; };
    var mt = $('#sys-mqtt-tag');
    if (mt) {
      mt.textContent = mqttText(s.mqttState);
      mt.className = 'tag' + (s.mqttState === 'online' ? '' : s.mqttState === 'connecting' ? ' warn' : ' off');
    }
    setTxt('sys-mqtt-hint', s.mqttState === 'online' ? ('已连接 ' + s.cfg.host + ':' + s.cfg.port) : (s.mqttError || '未连接'));
    setTxt('sys-fw', s.fw || '--');
    setTxt('sys-wifi', s.wifiSsid || '--');
    setTxt('sys-wifi-state', s.wifiState === null || s.wifiState === undefined ? '--' : (store.WIFI_STATE_TEXT[s.wifiState] || ('状态 ' + s.wifiState)) + (s.wifiFallback ? '（已回滚）' : ''));
    setTxt('sys-last-data', s.lastStatusAt ? fmtTime(s.lastStatusAt, true) + (s.dataSource === 'demo' ? ' · 演示' : ' · 实时') : '--');
    setTxt('sys-msg-count', String(s.msgCount));
    setTxt('sys-data-hist', String(s.history.length));
    setTxt('sys-data-alarms', String(s.alarms.length));
    var sw = $('#sys-demo-switch');
    if (sw) sw.classList.toggle('on', !!s.demoEnabled);
    renderWifiHistory();
    renderTerminal();
  }

  function renderTerminal() {
    var logs = store.state.logs || [];
    var out = $('#sys-term-out');
    if (out) {
      var rows = logs.slice(0, 60).slice().reverse();
      out.innerHTML = rows.map(function (l) {
        var dir = l.dir === 'tx' ? 'TX' : l.dir === 'rx' ? 'RX' : 'SYS';
        return '<div class="t-line t-' + l.dir + '">[' + fmtTime(l.t, true) + '] ' + dir + '  ' + esc(l.text) + '</div>';
      }).join('') || '<div class="t-line">等待指令…</div>';
      out.scrollTop = out.scrollHeight;
    }
    var list = $('#sys-log-list');
    if (list) list.innerHTML = logs.slice(0, 60).map(logRowHtml).join('') || '<div class="empty-box">暂无日志</div>';
  }

  // WiFi 历史
  function getWifiHist() {
    try {
      var v = JSON.parse(localStorage.getItem(HIST_WIFI_KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function saveWifiHist(list) {
    try { localStorage.setItem(HIST_WIFI_KEY, JSON.stringify(list.slice(0, 8))); } catch (e) { /* ignore */ }
  }
  function addWifiHist(ssid, pass) {
    var list = getWifiHist().filter(function (it) { return it && it.ssid !== ssid; });
    list.unshift({ ssid: ssid, pass: pass || '' });
    saveWifiHist(list);
    renderWifiHistory();
  }
  function renderWifiHistory() {
    var box = $('#sys-wifi-history');
    if (!box) return;
    var list = getWifiHist();
    if (!list.length) { box.innerHTML = '<span style="font-size:11px;color:var(--muted)">暂无记录，配网成功后会自动保存</span>'; return; }
    box.innerHTML = list.map(function (it, i) {
      return '<span class="wh-item" data-idx="' + i + '" title="点击填入"><span>' + esc(it.ssid) + '</span>' +
        '<span class="x" data-act="wifi-hist-del" data-idx="' + i + '" title="删除">×</span></span>';
    }).join('');
  }

  // ---------------- 统一渲染调度 ----------------
  function renderCurrent(force) {
    renderTop();
    var st = store.state.status;
    if (_view === 'overview') renderOverview(st);
    else if (_view === 'env') renderEnv(st);
    else if (_view === 'control') renderControl(st);
    else if (_view === 'analysis') renderAnalysis(st);
    else if (_view === 'alarm') renderAlarm();
    else if (_view === 'decision') renderDecision(st);
    else if (_view === 'system') renderSystem();
    updateScenes(st);
  }

  function scheduleRender() {
    if (_renderTimer) return;
    _renderTimer = setTimeout(function () {
      _renderTimer = null;
      try { renderCurrent(); } catch (e) { /* 避免单次渲染异常阻塞后续 */ if (global.console) console.error(e); }
    }, 120);
  }

  function renderAll() {
    renderTop();
    renderCurrent(true);
    charts.resizeAll();
  }

  // ---------------- 视图切换 ----------------
  function switchView(name) {
    if (VIEW_NAMES.indexOf(name) < 0) name = 'overview';
    _view = name;
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + name); });
    $$('.nav-item').forEach(function (n) { n.classList.toggle('active', n.dataset.view === name); });
    try {
      if (location.hash !== '#/' + name) history.replaceState(null, '', '#/' + name);
    } catch (e) { /* file:// 下可能受限 */ }
    if (name === 'system') fillSystemForm();
    if (name === 'control') fillParams();
    // 等布局生效后渲染并 resize
    setTimeout(function () {
      layoutAllPlanes();
      renderCurrent(true);
      charts.resizeAll();
    }, 20);
  }

  // ---------------- 指令操作 ----------------
  function doSend(cmd, okText) {
    if (!cmd) return Promise.resolve();
    return store.sendCmd(cmd).then(function (res) {
      if (res === 'NOACK') toast('指令已下发，但未收到设备回执（旧固件不支持）', 'warn');
      else toast(okText || ('已下发：' + cmd), 'ok');
      setTimeout(store.requestStatus, 500);
      return true;
    }).catch(function (err) {
      toast((err && err.message) || '下发失败', 'err');
      throw err;
    });
  }
  function fire(cmd, okText) { doSend(cmd, okText).catch(function () {}); }

  function toggleDev(dev) {
    var st = store.state.status;
    if (!st) { toast('暂无设备状态，无法下发', 'err'); return; }
    var cmd;
    if (dev === 'curtain') cmd = (st.curtain || 0) > 0 ? 'CURTAIN,0' : 'CURTAIN,100';
    else if (dev === 'light') cmd = st.light ? 'LIGHT,0' : 'LIGHT,1';
    else cmd = dev.toUpperCase() + ',' + (st[dev] ? '0' : '1');
    fire(cmd, '已下发：' + cmd);
  }
  function setMode(v) { fire('MODE,' + v, v === 'AUTO' ? '已切换到自动模式' : '已切换到手动模式'); }
  function runScene(v) {
    if (v === 'vent') {
      fire('MODE,MANUAL', '一键通风：切换手动模式');
      setTimeout(function () { fire('CURTAIN,100', '已展开卷帘'); }, 350);
      setTimeout(function () { fire('FAN,1', '已开启风扇'); }, 700);
    } else if (v === 'light') {
      fire('MODE,MANUAL', '一键补光：切换手动模式');
      setTimeout(function () { fire('LIGHT,80', '补光灯已调至 80%'); }, 350);
    } else if (v === 'curtain') {
      fire('CURTAIN,100', '卷帘已展开');
    } else if (v === 'off') {
      fire('PUMP,0', '水泵已关闭');
      setTimeout(function () { fire('FAN,0', '风扇已关闭'); }, 300);
      setTimeout(function () { fire('HEAT,0', '加热棒已关闭'); }, 600);
      setTimeout(function () { fire('LIGHT,0', '补光灯已关闭'); }, 900);
    }
  }

  function readParamsFromDevice() {
    store.readParams().then(function () {
      fillParams();
      toast('已读取设备阈值', 'ok');
    }).catch(function (err) { toast((err && err.message) || '读取失败', 'err'); });
  }

  function saveParamsToDevice() {
    var vals = collectParams();
    var P = store.state.params;
    var errMsg = '';
    store.PARAM_META.forEach(function (p) {
      var v = vals[p.key];
      if (v === null || isNaN(v) || v < p.min || v > p.max) errMsg = p.label + ' 需在 ' + p.min + ' ~ ' + p.max + ' 之间';
      else if (v === null) errMsg = errMsg || (p.label + ' 无效');
    });
    if (errMsg) { toast(errMsg, 'err'); return; }
    var pairs = [['TEMP_LO', 'TEMP_HI'], ['HUMI_LO', 'HUMI_HI'], ['SOIL_LO', 'SOIL_HI'], ['WATER_LO', 'WATER_HI'], ['LIGHT_LO', 'LIGHT_HI'], ['HEAT_LO', 'HEAT_HI']];
    for (var i = 0; i < pairs.length; i++) {
      if (vals[pairs[i][0]] >= vals[pairs[i][1]]) {
        var pm = paramMeta(pairs[i][0]);
        toast((pm ? pm.group : '') + '：下限必须小于上限', 'err');
        return;
      }
    }
    var keys = Object.keys(vals).filter(function (k) { return Number(vals[k]) !== Number(P[k]); });
    if (!keys.length) {
      store.saveParams().then(function () { toast('阈值未改动，已发送保存指令', 'ok'); })
        .catch(function (err) { toast((err && err.message) || '保存失败', 'err'); });
      return;
    }
    toast('正在写入 ' + keys.length + ' 项阈值…', '');
    var chain = Promise.resolve();
    keys.forEach(function (k) {
      chain = chain.then(function () { return store.setParam(k, vals[k]); });
    });
    chain.then(function () { return store.saveParams(); })
      .then(function () { fillParams(); toast('阈值已保存到设备 EEPROM', 'ok'); })
      .catch(function (err) { toast((err && err.message) || '保存失败', 'err'); });
  }

  function resetDefaultParams() {
    if (!global.confirm('恢复默认阈值？将下发 DEFAULT 指令并重写设备 EEPROM。')) return;
    doSend('DEFAULT', '已恢复默认阈值').then(function () {
      setTimeout(readParamsFromDevice, 500);
    }).catch(function () {});
  }

  // WiFi 配网
  function doProvision() {
    if (_provBusy) return;
    var ssidEl = $('#sys-ssid'), passEl = $('#sys-ssid-pass');
    var ssid = (ssidEl.value || '').trim();
    var pass = passEl.value || '';
    if (!ssid) { toast('请输入 WiFi 名称', 'err'); ssidEl.focus(); return; }
    if (/[,\r\n]/.test(ssid)) { toast('WiFi 名称不能包含逗号', 'err'); return; }
    if (pass && pass.length < 8) { toast('WPA/WPA2 密码至少 8 位；开放网络请留空', 'err'); return; }
    if (!store.isOnline() && !store.isDemo()) { toast('云端未连接，无法下发配网指令', 'err'); return; }
    _provBusy = true;
    var prog = $('#sys-wifi-progress');
    var fillEl = $('#sys-wifi-progress-fill');
    var textEl = $('#sys-wifi-progress-text');
    var pctEl = $('#sys-wifi-progress-pct');
    prog.hidden = false;
    fillEl.classList.remove('err');
    fillEl.style.width = '0%';
    textEl.textContent = '准备中…';
    pctEl.textContent = '0%';
    store.provisionWifi(ssid, pass, function (p) {
      var pct = Math.round(p.index / p.total * 100);
      fillEl.style.width = pct + '%';
      pctEl.textContent = pct + '%';
      textEl.textContent = p.text;
    }).then(function (res) {
      fillEl.style.width = '100%';
      pctEl.textContent = '100%';
      textEl.textContent = res && res.compat ? '已用旧固件兼容模式发送，设备正在重连 WiFi' : '配网成功，设备已上线';
      addWifiHist(ssid, pass);
      toast(res && res.compat ? '已发送（旧固件兼容模式）' : '配网成功，设备已切换网络', 'ok');
      setTimeout(function () { store.readVersion().catch(function () {}); store.readWifi().catch(function () {}); }, 800);
    }).catch(function (err) {
      fillEl.classList.add('err');
      textEl.textContent = '配网失败：' + ((err && err.message) || '未知错误');
      toast('配网失败：' + ((err && err.message) || '未知错误'), 'err');
    }).then(function () {
      _provBusy = false;
    });
  }

  function readMqttForm() {
    var cfg = {
      host: ($('#sys-host').value || '').trim(),
      port: Number($('#sys-port').value) || 8083,
      path: ($('#sys-path').value || '/mqtt').trim(),
      username: ($('#sys-user').value || '').trim(),
      password: $('#sys-pass').value || '',
      topicCmd: ($('#sys-topic-cmd').value || '').trim() || store.DEFAULT_MQTT.topicCmd,
      topicStatus: ($('#sys-topic-status').value || '').trim() || store.DEFAULT_MQTT.topicStatus,
      topicReply: ($('#sys-topic-reply').value || '').trim() || store.DEFAULT_MQTT.topicReply,
      keepalive: 60
    };
    if (!cfg.host) { toast('请填写 Broker 地址', 'err'); return null; }
    return cfg;
  }

  function sendTermInput() {
    var inp = $('#sys-term-input');
    var cmd = (inp.value || '').trim();
    if (!cmd) return;
    if (!store.isOnline() && !store.isDemo()) { toast('云端未连接，无法发送指令', 'err'); return; }
    var ok = store.sendRaw(cmd);
    if (!ok) { toast('发送失败', 'err'); return; }
    inp.value = '';
    renderTerminal();
    scheduleRender();
  }

  // ---------------- 事件 ----------------
  function handleSceneAct(btn) {
    var stage = btn.closest('.scene-stage');
    var card = btn.closest('.scene-card');
    if (!stage) return;
    var act = btn.dataset.sceneAct;
    if (act === 'tilt') {
      var on = stage.classList.toggle('tilt');
      btn.classList.toggle('on', on);
    } else if (act === 'heat') {
      var onH = stage.classList.toggle('heat-on');
      btn.classList.toggle('on', onH);
    } else if (act === 'labels') {
      var off = stage.classList.toggle('labels-off');
      btn.classList.toggle('on', !off);
    } else if (act === 'full') {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else if (card && card.requestFullscreen) card.requestFullscreen();
      } catch (e) { /* ignore */ }
    }
  }

  function handleAction(el) {
    var act = el.dataset.act;
    var st = store.state;
    switch (act) {
      case 'toggle': toggleDev(el.dataset.dev); break;
      case 'mode': setMode(el.dataset.value); break;
      case 'scene': runScene(el.dataset.value); break;
      case 'curtain': fire('CURTAIN,' + el.dataset.value, '卷帘：' + el.dataset.value); break;
      case 'light-auto': fire('LIGHT,AUTO', '补光灯已切换为光控自动'); break;
      case 'exec-cmd': fire(el.dataset.cmd, '已执行：' + el.dataset.cmd); break;
      case 'alarm-ack': store.ackAlarm(el.dataset.id); toast('已标记为已处理', 'ok'); break;
      case 'alarm-refresh':
        store.requestStatus();
        store.query('STATUS', 'temp=', 2600, { quiet: true }).then(function () { toast('已刷新设备状态', 'ok'); }).catch(function () { toast('刷新超时，请检查连接', 'err'); });
        break;
      case 'alarm-clear':
        if (global.confirm('确定清空全部历史告警记录？')) { store.clearAlarms(); toast('告警记录已清空', 'ok'); }
        break;
      case 'params-read': readParamsFromDevice(); break;
      case 'params-save': saveParamsToDevice(); break;
      case 'params-default': resetDefaultParams(); break;
      case 'an-export-csv': toast(store.exportCsv() !== false ? '已导出 CSV 文件' : '导出失败', 'ok'); break;
      case 'an-export-json': store.exportJson(); toast('已导出 JSON 报告', 'ok'); break;
      case 'an-demo-more':
        toast(store.loadMoreDemoHistory() ? '已补全 24 小时演示历史' : '历史数据已足够，无需补全', 'ok');
        break;
      case 'mqtt-connect': {
        var cfg = readMqttForm();
        if (cfg) { store.connectMqtt(cfg); toast('正在连接 ' + cfg.host + ':' + cfg.port, ''); }
        break;
      }
      case 'mqtt-disconnect': store.disconnectMqtt(); toast('已断开云端连接', ''); break;
      case 'mqtt-reconnect': store.connectMqtt(); toast('正在重新连接…', ''); break;
      case 'dev-refresh': case 'dev-read-all':
        store.readVersion().then(function () { return store.readWifi(); }).then(function () {
          toast('已读取设备版本与网络信息', 'ok');
        }).catch(function (err) { toast((err && err.message) || '读取失败', 'err'); });
        break;
      case 'dev-sync-time':
        store.syncTime().then(function (t) {
          $('#sys-rtc-state').textContent = '已同步 ' + t;
          toast('设备时间已同步：' + t, 'ok');
        }).catch(function (err) { toast((err && err.message) || '校时失败', 'err'); });
        break;
      case 'toggle-pass': {
        var p = $('#sys-ssid-pass');
        if (p) { var show = p.type === 'password'; p.type = show ? 'text' : 'password'; el.textContent = show ? '隐藏' : '显示'; }
        break;
      }
      case 'wifi-provision': doProvision(); break;
      case 'wifi-rollback':
        if (!global.confirm('确定恢复默认 WiFi（abcd）？设备将用默认网络重新连接。')) break;
        doSend('WIFIROLLBACK', '已下发恢复默认 WiFi').then(function () {
          setTimeout(function () { store.readWifi().catch(function () {}); }, 1200);
        }).catch(function () {});
        break;
      case 'wifi-clear-history':
        if (global.confirm('清空本机保存的常用 WiFi 记录？')) { saveWifiHist([]); renderWifiHistory(); toast('已清空', 'ok'); }
        break;
      case 'wifi-hist-del': {
        var idx = Number(el.dataset.idx);
        var list = getWifiHist();
        var cur = list[idx];
        if (cur) { list.splice(idx, 1); saveWifiHist(list); renderWifiHistory(); toast('已删除 ' + cur.ssid, ''); }
        break;
      }
      case 'demo-toggle':
        store.setDemoEnabled(!st.demoEnabled);
        if (st.demoEnabled) { store.startDemo(); toast('已开启演示数据', 'ok'); }
        else toast('已关闭演示数据，等待真实设备数据', '');
        break;
      case 'sys-export-csv': store.exportCsv(); toast('已导出历史 CSV', 'ok'); break;
      case 'sys-export-json': store.exportJson(); toast('已导出 JSON 报告', 'ok'); break;
      case 'sys-clear-hist':
        if (global.confirm('确定清空本地历史采样点？告警记录不受影响。')) { store.clearHistory(); toast('历史数据已清空', 'ok'); }
        break;
      case 'sys-clear-alarms':
        if (global.confirm('确定清空全部告警记录？')) { store.clearAlarms(); toast('告警记录已清空', 'ok'); }
        break;
      case 'term-send': sendTermInput(); break;
      case 'term-clear-log': st.logs.length = 0; store.notify(); toast('日志已清空', ''); break;
      default: break;
    }
  }

  function bindEvents() {
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;

      // 删除历史 WiFi 项（先于 wh-item 判断）
      var delHist = t.closest('[data-act="wifi-hist-del"]');
      if (delHist) { handleAction(delHist); return; }

      // 历史 WiFi 点击填入
      var whItem = t.closest('.wh-item');
      if (whItem) {
        var list = getWifiHist();
        var it = list[Number(whItem.dataset.idx)];
        if (it) {
          var sEl = $('#sys-ssid'), pEl = $('#sys-ssid-pass');
          if (sEl) sEl.value = it.ssid;
          if (pEl) pEl.value = it.pass || '';
          toast('已填入 ' + it.ssid + (it.pass ? '（含已保存密码）' : ''), '');
        }
        return;
      }

      // 导航 / 跳转
      var navEl = t.closest('.nav-item[data-view]');
      if (navEl) { switchView(navEl.dataset.view); return; }
      var gotoEl = t.closest('[data-goto]');
      if (gotoEl) { switchView(gotoEl.dataset.goto); return; }

      // 场景工具按钮
      var sceneBtn = t.closest('[data-scene-act]');
      if (sceneBtn) { handleSceneAct(sceneBtn); return; }

      // 场景热点 → 环境监测
      var hs = t.closest('.hotspot');
      if (hs) { switchView('env'); return; }

      // 分析页范围 / 指标
      var rbtn = t.closest('.rbtn[data-range]');
      if (rbtn) {
        _anRange = Number(rbtn.dataset.range);
        $$('.rbtn').forEach(function (b) { b.classList.toggle('active', b === rbtn); });
        renderAnalysis(store.state.status);
        charts.resizeView($('#view-analysis'));
        return;
      }
      var mchip = t.closest('.mchip[data-key]');
      if (mchip) {
        _anKey = mchip.dataset.key;
        $$('.mchip').forEach(function (b) { b.classList.toggle('active', b === mchip); });
        renderAnalysis(store.state.status);
        return;
      }
      // 环境页指标 tab
      var mtab = t.closest('.mtab[data-key]');
      if (mtab) {
        _envKey = mtab.dataset.key;
        $$('.mtab').forEach(function (b) { b.classList.toggle('active', b === mtab); });
        renderEnv(store.state.status);
        return;
      }
      // 告警筛选
      var fchip = t.closest('.fchip[data-level]');
      if (fchip) {
        _alFilter = fchip.dataset.level;
        $$('.fchip').forEach(function (b) { b.classList.toggle('active', b === fchip); });
        renderAlarm();
        return;
      }
      // 终端快捷指令
      var tchip = t.closest('.tchip[data-cmd]');
      if (tchip) {
        var inp = $('#sys-term-input');
        if (inp) inp.value = tchip.dataset.cmd;
        sendTermInput();
        return;
      }
      // 通用动作
      var actEl = t.closest('[data-act]');
      if (actEl) { handleAction(actEl); return; }
    });

    // 滑块输入
    document.addEventListener('input', function (e) {
      var el = e.target;
      if (!el || el.tagName !== 'INPUT') return;
      if (el.type === 'range') {
        var id = el.id, v = Number(el.value);
        setRangePct(el);
        if (id === 'ov-bri' || id === 'ctrl-bri') {
          $('#ov-bri-val').textContent = v + '%';
          $('#ctrl-bri-val').textContent = v + '%';
          _drag.bri = v;
        } else if (id === 'ov-curtain' || id === 'ctrl-curtain') {
          $('#ov-curtain-val').textContent = v + '%';
          $('#ctrl-curtain-val').textContent = v + '%';
          _drag.curtain = v;
        }
      } else if (el.dataset && el.dataset.param) {
        _paramsDirty = true;
      }
    });

    // 滑块松手下发
    document.addEventListener('change', function (e) {
      var el = e.target;
      if (!el || el.tagName !== 'INPUT' || el.type !== 'range') return;
      var id = el.id, v = Number(el.value);
      if (id === 'ov-bri' || id === 'ctrl-bri') {
        delete _drag.bri;
        if (v < 2) v = 2;
        fire('LIGHT,' + v, '补光灯亮度 ' + v + '%');
      } else if (id === 'ov-curtain' || id === 'ctrl-curtain') {
        delete _drag.curtain;
        fire('CURTAIN,' + v, '卷帘开度 ' + v + '%');
      }
    });

    // 终端回车
    var term = $('#sys-term-input');
    if (term) term.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); sendTermInput(); }
    });

    // 全屏
    var fsBtn = $('#btn-fullscreen');
    if (fsBtn) fsBtn.addEventListener('click', function () {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen();
      } catch (e) { /* ignore */ }
    });

    // 窗口尺寸变化
    var rsTimer = null;
    global.addEventListener('resize', function () {
      if (rsTimer) clearTimeout(rsTimer);
      rsTimer = setTimeout(function () {
        layoutAllPlanes();
        charts.resizeAll();
      }, 120);
    });
    document.addEventListener('fullscreenchange', function () {
      setTimeout(function () { layoutAllPlanes(); charts.resizeAll(); }, 120);
    });
    global.addEventListener('hashchange', function () {
      var h = (location.hash || '').replace(/^#\/?/, '');
      if (VIEW_NAMES.indexOf(h) >= 0 && h !== _view) switchView(h);
    });
  }

  // ---------------- 演示数据兜底 ----------------
  function checkDemoFallback() {
    var s = store.state;
    if (s.demoRunning) return;
    if (!s.demoEnabled) return;
    var now = Date.now();
    if (s.lastRealAt && now - s.lastRealAt < 45000) return;   // 45s 内有真实数据
    if (s.lastStatusAt && now - s.lastStatusAt < 6000) return;
    store.startDemo();
  }

  // ---------------- 初始化 ----------------
  function init() {
    buildTiles();
    buildDeviceCards();
    buildParamGrid();
    $$('[data-scene]').forEach(mountScene);
    fillSystemForm();
    renderWifiHistory();
    bindEvents();
    tickClock();
    setInterval(tickClock, 1000);

    store.subscribe(function () { scheduleRender(); });
    store.init();

    var h = (location.hash || '').replace(/^#\/?/, '');
    switchView(VIEW_NAMES.indexOf(h) >= 0 ? h : 'overview');

    setInterval(checkDemoFallback, 2500);
    setTimeout(checkDemoFallback, 3600);
    setTimeout(function () { renderAll(); layoutAllPlanes(); }, 400);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 暴露少量接口便于调试
  GH.app = { switchView: switchView, toast: toast, doSend: doSend };
})(window);
