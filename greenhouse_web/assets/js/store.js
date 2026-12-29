/* 数据仓库：MQTT 接入、状态解析、历史/告警/日志、演示数据生成、决策规则、命令队列 */
(function (global) {
  'use strict';
  var GH = global.GH = global.GH || {};

  var CFG_KEY = 'gh_web_cfg_v1';
  var HIST_KEY = 'gh_web_hist_v1';
  var ALARM_KEY = 'gh_web_alarms_v1';
  var MAX_HIST = 1800;
  var MAX_ALARMS = 80;
  var MAX_LOGS = 120;

  var DEFAULT_MQTT = {
    host: '101.132.249.184',
    port: 8083,
    path: '/mqtt',
    username: 'manager',
    password: '123456789Bqh',
    topicCmd: 'dev/greenhouse/cmd',
    topicStatus: 'dev/greenhouse/status',
    topicReply: 'dev/greenhouse/reply',
    keepalive: 60
  };

  var PARAM_META = [
    { key: 'TEMP_HI', label: '温度上限', unit: '℃', min: 1, max: 60, group: '空气温度' },
    { key: 'TEMP_LO', label: '温度下限', unit: '℃', min: 0, max: 59, group: '空气温度' },
    { key: 'HUMI_HI', label: '湿度上限', unit: '%', min: 1, max: 100, group: '空气湿度' },
    { key: 'HUMI_LO', label: '湿度下限', unit: '%', min: 0, max: 99, group: '空气湿度' },
    { key: 'SOIL_HI', label: '土壤上限', unit: '%', min: 1, max: 100, group: '土壤湿度' },
    { key: 'SOIL_LO', label: '土壤下限', unit: '%', min: 0, max: 99, group: '土壤湿度' },
    { key: 'WATER_HI', label: '水位上限', unit: '%', min: 1, max: 100, group: '水箱水位' },
    { key: 'WATER_LO', label: '水位下限', unit: '%', min: 0, max: 99, group: '水箱水位' },
    { key: 'LIGHT_HI', label: '光照上限', unit: 'lx', min: 0, max: 20000, group: '光照' },
    { key: 'LIGHT_LO', label: '光照下限', unit: 'lx', min: 0, max: 20000, group: '光照' },
    { key: 'HEAT_HI', label: '加热上限', unit: '℃', min: 1, max: 60, group: '加热棒' },
    { key: 'HEAT_LO', label: '加热下限', unit: '℃', min: 0, max: 59, group: '加热棒' }
  ];

  var DEFAULT_PARAMS = {
    TEMP_HI: 32, TEMP_LO: 12,
    HUMI_HI: 80, HUMI_LO: 40,
    SOIL_HI: 70, SOIL_LO: 45,
    WATER_HI: 95, WATER_LO: 30,
    LIGHT_HI: 20000, LIGHT_LO: 2000,
    HEAT_HI: 22, HEAT_LO: 14
  };

  // 指标元数据（用于卡片、图表、导出）
  var METRICS = [
    { key: 'temp', label: '空气温度', unit: '℃', color: '#ff9f43', icon: 'temp', digits: 1, ideal: [18, 28], max: 45 },
    { key: 'humi', label: '空气湿度', unit: '%RH', color: '#35b6ff', icon: 'humi', digits: 0, ideal: [50, 70], max: 100 },
    { key: 'soil', label: '土壤湿度', unit: '%', color: '#c58c5a', icon: 'soil', digits: 0, ideal: [50, 70], max: 100 },
    { key: 'water', label: '水箱水位', unit: '%', color: '#2dd4bf', icon: 'water', digits: 0, ideal: [40, 90], max: 100 },
    { key: 'lux', label: '光照强度', unit: 'lx', color: '#f5c542', icon: 'lux', digits: 0, ideal: [3000, 15000], max: 20000 },
    { key: 'co2', label: 'CO₂ 浓度', unit: 'ppm', color: '#8f9dff', icon: 'air', digits: 0, ideal: [350, 1000], max: 2000 },
    { key: 'aqi', label: '空气质量', unit: 'AQI', color: '#59e08a', icon: 'leaf', digits: 0, ideal: [0, 50], max: 150 },
    { key: 'tvoc', label: 'TVOC', unit: 'mg/m³', color: '#c792ea', icon: 'air', digits: 1, ideal: [0, 0.6], max: 2 },
    { key: 'hcho', label: '甲醛', unit: 'mg/m³', color: '#ff7b89', icon: 'air', digits: 2, ideal: [0, 0.08], max: 0.3 },
    { key: 'voc', label: 'VOC', unit: 'mg/m³', color: '#b39ddb', icon: 'air', digits: 1, ideal: [0, 0.6], max: 2 }
  ];

  // 告警规则：cmp(v, limit) 为真即越限
  var ALARM_RULES = [
    { key: 'TEMP_HI', level: 'critical', title: '温度过高', metric: 'temp', unit: '℃', limitKey: 'TEMP_HI', cmp: 'gt', text: '建议开启风扇降温并展开遮阳卷帘', action: { label: '开启风扇', cmd: 'FAN,1' } },
    { key: 'TEMP_LO', level: 'major', title: '温度过低', metric: 'temp', unit: '℃', limitKey: 'TEMP_LO', cmp: 'lt', text: '建议开启加热棒并关闭卷帘保温', action: { label: '开启加热', cmd: 'HEAT,1' } },
    { key: 'HUMI_HI', level: 'minor', title: '湿度过高', metric: 'humi', unit: '%', limitKey: 'HUMI_HI', cmp: 'gt', text: '建议开启风扇通风除湿', action: { label: '开启风扇', cmd: 'FAN,1' } },
    { key: 'HUMI_LO', level: 'minor', title: '湿度过低', metric: 'humi', unit: '%', limitKey: 'HUMI_LO', cmp: 'lt', text: '空气偏干，适当通风或补水', action: null },
    { key: 'SOIL_LO', level: 'major', title: '土壤缺水', metric: 'soil', unit: '%', limitKey: 'SOIL_LO', cmp: 'lt', text: '建议开启水泵灌溉', action: { label: '开启水泵', cmd: 'PUMP,1' } },
    { key: 'SOIL_HI', level: 'minor', title: '土壤过湿', metric: 'soil', unit: '%', limitKey: 'SOIL_HI', cmp: 'gt', text: '建议停止灌溉，避免烂根', action: { label: '关闭水泵', cmd: 'PUMP,0' } },
    { key: 'WATER_LO', level: 'major', title: '水箱水位过低', metric: 'water', unit: '%', limitKey: 'WATER_LO', cmp: 'lt', text: '请及时向水箱补水', action: null },
    { key: 'WATER_HI', level: 'minor', title: '水箱水位达到上限', metric: 'water', unit: '%', limitKey: 'WATER_HI', cmp: 'gt', text: '水位已满，请注意溢水', action: null },
    { key: 'LIGHT_LO', level: 'minor', title: '光照不足', metric: 'lux', unit: 'lx', limitKey: 'LIGHT_LO', cmp: 'lt', text: '建议开启补光灯', action: { label: '开启补光', cmd: 'LIGHT,80' } },
    { key: 'LIGHT_HI', level: 'minor', title: '光照过强', metric: 'lux', unit: 'lx', limitKey: 'LIGHT_HI', cmp: 'gt', text: '建议展开遮阳卷帘', action: { label: '展开卷帘', cmd: 'CURTAIN,100' } },
    { key: 'AQI_HI', level: 'minor', title: '空气质量异常', metric: 'aqi', unit: 'AQI', limitKey: null, limit: 100, cmp: 'gt', text: 'AQI 超过 100，建议加强通风', action: { label: '开启风扇', cmd: 'FAN,1' } },
    { key: 'CO2_HI', level: 'minor', title: 'CO₂ 浓度偏高', metric: 'co2', unit: 'ppm', limitKey: null, limit: 1500, cmp: 'gt', text: 'CO₂ 偏高，建议开窗通风', action: { label: '开启风扇', cmd: 'FAN,1' } }
  ];

  // ---------------- 持久化小工具 ----------------
  function readJSON(key, def) {
    try {
      var s = global.localStorage.getItem(key);
      if (!s) return def;
      return JSON.parse(s);
    } catch (e) { return def; }
  }
  function writeJSON(key, val) {
    try { global.localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* 超出配额忽略 */ }
  }
  function nowMs() { return Date.now(); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtClock(ts, withSec) {
    var d = new Date(ts);
    var s = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (withSec) s += ':' + pad2(d.getSeconds());
    return s;
  }
  function fmtDateTime(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function toNum(v) {
    if (v === undefined || v === null || v === '' || v === '--') return null;
    var n = Number(v);
    return isNaN(n) ? null : n;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // ---------------- 状态 ----------------
  var cfg = readJSON(CFG_KEY, null);
  if (!cfg || typeof cfg !== 'object' || !cfg.host) cfg = JSON.parse(JSON.stringify(DEFAULT_MQTT));
  if (!cfg.topicCmd) cfg = JSON.parse(JSON.stringify(DEFAULT_MQTT));

  var state = {
    cfg: cfg,
    mqttState: 'offline',
    mqttError: '',
    connectedAt: 0,
    msgCount: 0,
    lastMsgAt: 0,
    rtt: null,
    dataSource: 'none',     // real | demo | none
    demoEnabled: true,      // 是否允许演示数据兜底
    status: null,
    lastStatusAt: 0,
    lastRealAt: 0,
    fw: '',
    wifiSsid: '',
    wifiState: null,
    wifiFallback: 0,
    params: JSON.parse(JSON.stringify(DEFAULT_PARAMS)),
    history: [],
    alarms: [],
    logs: [],
    demoRunning: false
  };

  var listeners = [];
  var waiters = [];
  var cmdChain = Promise.resolve();
  var lastHistPush = 0;
  var lastHistSave = 0;
  var lastStatusLogAt = 0;

  // 历史 / 告警恢复
  var savedHist = readJSON(HIST_KEY, null);
  if (Array.isArray(savedHist) && savedHist.length >= 8) state.history = savedHist;
  var savedAlarms = readJSON(ALARM_KEY, null);
  if (Array.isArray(savedAlarms)) state.alarms = savedAlarms;

  function notify() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](); } catch (e) { /* ignore */ }
    }
  }

  function subscribe(fn) {
    listeners.push(fn);
    return function () {
      var idx = listeners.indexOf(fn);
      if (idx >= 0) listeners.splice(idx, 1);
    };
  }

  function log(dir, text) {
    state.logs.unshift({ t: nowMs(), dir: dir, text: String(text) });
    if (state.logs.length > MAX_LOGS) state.logs.length = MAX_LOGS;
  }

  // ---------------- 解析 ----------------
  function parseStatus(raw) {
    if (!raw || raw.indexOf('temp=') !== 0) return null;
    var map = {};
    var parts = String(raw).split(',');
    for (var i = 0; i < parts.length; i++) {
      var idx = parts[i].indexOf('=');
      if (idx > 0) map[parts[i].slice(0, idx).trim()] = parts[i].slice(idx + 1).trim();
    }
    return {
      raw: String(raw),
      temp: toNum(map.temp),
      humi: toNum(map.humi),
      lux: toNum(map.lux),
      tvoc: toNum(map.tvoc),
      co2: toNum(map.co2),
      hcho: toNum(map.hcho),
      voc: toNum(map.voc),
      aqi: toNum(map.aqi),
      soil: toNum(map.soil),
      water: toNum(map.water),
      pump: toNum(map.pump) || 0,
      fan: toNum(map.fan) || 0,
      heat: toNum(map.heat) || 0,
      light: toNum(map.light) || 0,
      lbri: toNum(map.lbri) || 0,
      lman: toNum(map.lman) || 0,
      curtain: toNum(map.curtain) || 0,
      mode: map.mode === 'AUTO' ? 'AUTO' : 'MANUAL',
      alarm: toNum(map.alarm) || 0
    };
  }

  function parseParam(raw) {
    if (!raw || raw.indexOf('PARAM,') !== 0) return null;
    var map = {};
    var parts = String(raw).slice(6).split(',');
    for (var i = 0; i < parts.length; i++) {
      var idx = parts[i].indexOf('=');
      if (idx > 0) {
        var k = parts[i].slice(0, idx).trim().toUpperCase();
        var v = Number(parts[i].slice(idx + 1).trim());
        if (!isNaN(v)) map[k] = v;
      }
    }
    return map;
  }

  // WIFI,<ssid>,<state>,<fallback>，兼容旧固件 WIFI,<ssid>
  function parseWifiLine(line) {
    var rest = line.slice(5);
    var parts = rest.split(',');
    var out = { ssid: parts[0] || '', state: null, fallback: 0 };
    if (parts.length >= 3) {
      var s = Number(parts[1]);
      var f = Number(parts[2]);
      out.state = isNaN(s) ? null : s;
      out.fallback = isNaN(f) ? 0 : f;
    } else if (parts.length === 2) {
      var s2 = Number(parts[1]);
      out.state = isNaN(s2) ? null : s2;
    }
    return out;
  }

  var WIFI_STATE_TEXT = {
    0: '启动中', 1: 'ESP 模块无应答', 2: '正在连接 WiFi', 3: '正在连接 MQTT',
    4: '在线', 5: 'WiFi 连接失败', 6: 'MQTT 连接失败', 7: '重试中'
  };

  // ---------------- 历史 ----------------
  function saveHistory() {
    var t = nowMs();
    if (t - lastHistSave < 4000) return;
    lastHistSave = t;
    writeJSON(HIST_KEY, state.history);
  }

  function saveHistoryNow() {
    lastHistSave = nowMs();
    writeJSON(HIST_KEY, state.history);
  }

  function histPoint(st, src) {
    return {
      t: nowMs(), src: src || 'real',
      temp: st.temp, humi: st.humi, lux: st.lux, soil: st.soil, water: st.water,
      co2: st.co2, tvoc: st.tvoc, hcho: st.hcho, voc: st.voc, aqi: st.aqi,
      pump: st.pump || 0, fan: st.fan || 0, heat: st.heat || 0, light: st.light || 0,
      lbri: st.lbri || 0, curtain: st.curtain || 0
    };
  }

  function pushHistory(st, src) {
    var t = nowMs();
    var minGap = src === 'real' ? 2500 : 30000;
    if (t - lastHistPush < minGap) return;
    lastHistPush = t;
    state.history.push(histPoint(st, src));
    // 超量抽稀：保留奇数索引 + 最新点
    if (state.history.length > MAX_HIST) {
      var old = state.history;
      var out = [];
      for (var i = 0; i < old.length; i++) {
        if (i % 2 === 1 || i >= old.length - 20) out.push(old[i]);
      }
      state.history = out;
    }
    saveHistory();
  }

  // ---------------- 告警 ----------------
  function saveAlarms() {
    writeJSON(ALARM_KEY, state.alarms);
  }

  function alarmLimit(rule) {
    if (rule.limitKey && state.params[rule.limitKey] !== undefined) return state.params[rule.limitKey];
    if (rule.limit !== undefined) return rule.limit;
    return null;
  }

  function checkRule(rule, st) {
    var v = st[rule.metric];
    if (v === null || v === undefined) return false;
    var lim = alarmLimit(rule);
    if (lim === null) return false;
    return rule.cmp === 'gt' ? v > lim : v < lim;
  }

  // 告警消抖：连续命中 ON_N 次才触发，连续恢复 OFF_N 次才清除，避免读数抖动刷屏
  var alarmStreak = {};
  function checkAlarms(st, src) {
    var t = nowMs();
    var changed = false;
    var ON_N = 3, OFF_N = 4;
    for (var i = 0; i < ALARM_RULES.length; i++) {
      var rule = ALARM_RULES[i];
      var lim = alarmLimit(rule);
      var v = st[rule.metric];
      var hit = checkRule(rule, st);
      var streak = alarmStreak[rule.key] || (alarmStreak[rule.key] = { hit: 0, miss: 0 });
      if (hit) { streak.hit++; streak.miss = 0; } else { streak.miss++; streak.hit = 0; }
      var active = null;
      for (var j = 0; j < state.alarms.length; j++) {
        if (state.alarms[j].key === rule.key && state.alarms[j].status === 'active') { active = state.alarms[j]; break; }
      }
      if (hit && !active && streak.hit >= ON_N) {
        state.alarms.unshift({
          id: 'a' + t + '_' + rule.key, key: rule.key, level: rule.level, title: rule.title,
          value: v, unit: rule.unit, limit: lim, text: rule.text,
          action: rule.action ? { label: rule.action.label, cmd: rule.action.cmd } : null,
          firstAt: t, lastAt: t, clearedAt: 0, status: 'active', src: src || 'real'
        });
        changed = true;
      } else if (hit && active) {
        active.value = v; active.limit = lim; active.lastAt = t;
      } else if (!hit && active && streak.miss >= OFF_N) {
        active.clearedAt = t; active.status = 'cleared';
        changed = true;
      }
    }
    if (state.alarms.length > MAX_ALARMS) state.alarms.length = MAX_ALARMS;
    if (changed) saveAlarms();
  }

  function alarmStats() {
    var todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    var ts = todayStart.getTime();
    var out = { active: 0, today: 0, critical: 0, major: 0, minor: 0, clearedToday: 0, total: state.alarms.length };
    for (var i = 0; i < state.alarms.length; i++) {
      var a = state.alarms[i];
      if (a.firstAt >= ts) out.today++;
      if (a.status === 'active') {
        out.active++;
        if (a.level === 'critical') out.critical++;
        else if (a.level === 'major') out.major++;
        else out.minor++;
      } else if (a.clearedAt >= ts) out.clearedToday++;
    }
    return out;
  }

  function clearAlarms() {
    state.alarms = [];
    saveAlarms();
    notify();
  }

  function ackAlarm(id) {
    for (var i = 0; i < state.alarms.length; i++) {
      if (state.alarms[i].id === id && state.alarms[i].status === 'active') {
        state.alarms[i].status = 'cleared';
        state.alarms[i].clearedAt = nowMs();
        state.alarms[i].acked = true;
        saveAlarms();
        notify();
        return true;
      }
    }
    return false;
  }

  // ---------------- 演示数据模型 ----------------
  var demo = {
    timer: null,
    m: null
  };

  function pseudo(seed) {
    var x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function dayCurve(h) {
    // 6:00~18:00 白天，返回 0~1
    if (h <= 6 || h >= 18) return 0;
    return Math.sin(Math.PI * (h - 6) / 12);
  }

  function demoModelReset() {
    var d = new Date();
    var h = d.getHours() + d.getMinutes() / 60;
    var day = dayCurve(h);
    demo.m = {
      temp: 22 + 7 * Math.sin(2 * Math.PI * (h - 9.5) / 24),
      humi: 62 - 14 * Math.sin(2 * Math.PI * (h - 9.5) / 24),
      lux: 14000 * day,
      soil: 56,
      water: 72,
      co2: 520 + 120 * (1 - day),
      tvoc: 0.36, voc: 0.36, hcho: 0.02, aqi: 34,
      pump: 0, fan: 0, heat: 0, light: 0, lightBri: 0, lman: 0,
      curtain: day > 0.55 ? 55 : 25, mode: 'AUTO', alarm: 0
    };
  }

  function demoStep() {
    if (!demo.m) demoModelReset();
    var m = demo.m;
    var d = new Date();
    var h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    var day = dayCurve(h);
    var seed = nowMs() / 2500;
    var n = function (amp) { return (pseudo(seed) - 0.5) * 2 * amp; };
    var P = state.params;

    // 环境目标值（日变化 + 平滑随机游走）
    var tTarget = 23 + 7.5 * Math.sin(2 * Math.PI * (h - 9.5) / 24) + n(0.6);
    if (m.fan) tTarget -= 1.6;
    if (m.heat) tTarget += 2.2;
    m.temp += (tTarget - m.temp) * 0.025 + n(0.12);
    if (m.temp > 39) m.temp = 39;
    if (m.temp < 6) m.temp = 6;

    var hTarget = 63 - 14 * Math.sin(2 * Math.PI * (h - 9.5) / 24) - (m.fan ? 5 : 0) + n(0.8);
    m.humi += (hTarget - m.humi) * 0.03 + n(0.25);
    m.humi = clamp(m.humi, 22, 96);

    var lTarget = day > 0 ? 15000 * day * (0.82 + 0.18 * pseudo(seed * 0.37)) : (m.light ? 350 : 8);
    m.lux += (lTarget - m.lux) * 0.16 + n(40);
    m.lux = clamp(m.lux, 0, 20000);

    // 土壤：自然蒸发，水泵灌溉上升
    if (m.pump) m.soil += 0.32 + n(0.04);
    else m.soil -= (0.02 + 0.03 * day) + n(0.005);
    m.soil = clamp(m.soil, 15, 92);

    if (m.pump) m.water -= 0.14;
    else m.water += 0.012;
    m.water = clamp(m.water, 8, 98);

    var cTarget = 470 + 160 * (1 - day) + (m.fan ? -60 : 0) + n(30);
    m.co2 += (cTarget - m.co2) * 0.1 + n(8);
    m.aqi += ((28 + 18 * (1 - day) + n(4)) - m.aqi) * 0.08;
    m.aqi = clamp(m.aqi, 10, 140);
    m.tvoc += ((0.3 + 0.1 * (1 - day) + n(0.03)) - m.tvoc) * 0.1;
    m.voc = m.tvoc;
    m.hcho += ((0.018 + 0.012 * (1 - day) + n(0.003)) - m.hcho) * 0.08;
    m.hcho = clamp(m.hcho, 0.005, 0.2);

    // 自动模式：模拟执行器联动（带 1~2 度回差）
    if (m.mode === 'AUTO') {
      if (m.temp > P.TEMP_HI - 1.5) m.fan = 1;
      else if (m.temp < P.TEMP_HI - 3.5) m.fan = 0;
      if (m.temp < P.TEMP_LO + 1.5) m.heat = 1;
      else if (m.temp > P.TEMP_LO + 3.5) m.heat = 0;
      if (m.soil < P.SOIL_LO + 3) m.pump = 1;
      else if (m.soil > P.SOIL_LO + 14) m.pump = 0;
      if (m.lux < P.LIGHT_LO - 600) { m.light = 1; m.lightBri = 78; m.lman = 0; }
      else if (m.lux > P.LIGHT_LO + 800) { m.light = 0; m.lightBri = 0; m.lman = 0; }
      if (m.lux > 15500) m.curtain = Math.min(100, m.curtain + 6);
      else if (m.lux < 8500) m.curtain = Math.max(0, m.curtain - 2);
    }
    m.alarm = m.water >= P.WATER_HI ? 1 : 0;
  }

  function demoStatus() {
    var m = demo.m;
    return {
      raw: '', demo: true,
      temp: Math.round(m.temp * 10) / 10,
      humi: Math.round(m.humi),
      lux: Math.round(m.lux),
      tvoc: Math.round(m.tvoc * 10) / 10,
      co2: Math.round(m.co2),
      hcho: Math.round(m.hcho * 100) / 100,
      voc: Math.round(m.voc * 10) / 10,
      aqi: Math.round(m.aqi),
      soil: Math.round(m.soil),
      water: Math.round(m.water),
      pump: m.pump, fan: m.fan, heat: m.heat, light: m.light,
      lbri: m.lightBri, lman: m.lman,
      curtain: Math.round(m.curtain),
      mode: m.mode, alarm: m.alarm
    };
  }

  // 生成过去 hours 小时的演示历史（每 8 分钟一点）
  function genDemoHistory(now, hours) {
    var out = [];
    var stepMs = 8 * 60 * 1000;
    var start = now - hours * 3600 * 1000;
    for (var t = start; t <= now; t += stepMs) {
      var d = new Date(t);
      var h = d.getHours() + d.getMinutes() / 60;
      var day = dayCurve(h);
      var idx = Math.floor(t / stepMs);
      var n = function (amp, k) { return (pseudo(idx * 1.7 + (k || 0) * 11.3) - 0.5) * 2 * amp; };
      var temp = 22.5 + 7.2 * Math.sin(2 * Math.PI * (h - 9.5) / 24) + n(0.9, 1);
      var humi = 62 - 13 * Math.sin(2 * Math.PI * (h - 9.5) / 24) + n(2.5, 2);
      var lux = day > 0 ? Math.max(0, 14000 * day * (0.86 + 0.14 * pseudo(idx * 0.77)) + n(150, 3)) : 0;
      var soil = 55 + 9 * Math.sin(2 * Math.PI * (h - 3) / 24 + 0.6) + n(1.6, 4);
      // 每天 6:30 / 13:00 / 19:30 三次灌溉脉冲
      [6.5, 13, 19.5].forEach(function (th) {
        var diff = h - th;
        if (diff >= 0 && diff < 2.2) soil += 11 * (1 - diff / 2.2);
      });
      soil = clamp(soil, 18, 90);
      var water = 71 + 8 * Math.sin(2 * Math.PI * (h - 7) / 24) + n(1.5, 5);
      var co2 = 500 + 150 * (1 - day) + n(35, 6);
      var aqi = clamp(30 + 16 * (1 - day) + n(6, 7), 10, 120);
      var tvoc = Math.max(0.05, 0.32 + 0.1 * (1 - day) + n(0.04, 8));
      var hcho = Math.max(0.005, 0.02 + 0.008 * (1 - day) + n(0.004, 9));
      out.push({
        t: t, src: 'demo',
        temp: Math.round(temp * 10) / 10,
        humi: Math.round(clamp(humi, 22, 96)),
        lux: Math.round(Math.max(0, lux)),
        soil: Math.round(soil),
        water: Math.round(clamp(water, 10, 98)),
        co2: Math.round(co2),
        tvoc: Math.round(tvoc * 10) / 10,
        hcho: Math.round(hcho * 100) / 100,
        voc: Math.round(tvoc * 10) / 10,
        aqi: Math.round(aqi),
        pump: (h >= 6.5 && h < 8.2) || (h >= 13 && h < 14.5) ? 1 : 0,
        fan: temp > 29 ? 1 : 0,
        heat: temp < 14 ? 1 : 0,
        light: lux < 1500 && lux > 300 ? 1 : 0,
        lbri: lux < 1500 ? 75 : 0,
        curtain: day > 0.6 ? 60 : 20
      });
    }
    return out;
  }

  function ensureHistory() {
    var last = state.history.length ? state.history[state.history.length - 1].t : 0;
    if (state.history.length >= 8 && nowMs() - last < 12 * 3600 * 1000) return;
    state.history = genDemoHistory(nowMs(), 24);
    saveHistoryNow();
  }

  function seedDemoAlarmsIfEmpty() {
    if (state.alarms.length > 0) return;
    var t = nowMs();
    var seed = [
      { key: 'TEMP_HI', level: 'critical', title: '温度过高', value: 33.4, unit: '℃', limit: 32, text: '建议开启风扇降温并展开遮阳卷帘', action: { label: '开启风扇', cmd: 'FAN,1' }, ago: 2.1 * 3600 * 1000, dur: 22 * 60000 },
      { key: 'SOIL_LO', level: 'major', title: '土壤缺水', value: 41, unit: '%', limit: 45, text: '建议开启水泵灌溉', action: { label: '开启水泵', cmd: 'PUMP,1' }, ago: 4.6 * 3600 * 1000, dur: 35 * 60000 },
      { key: 'WATER_LO', level: 'major', title: '水箱水位过低', value: 26, unit: '%', limit: 30, text: '请及时向水箱补水', action: null, ago: 7.2 * 3600 * 1000, dur: 0 },
      { key: 'LIGHT_LO', level: 'minor', title: '光照不足', value: 820, unit: 'lx', limit: 2000, text: '建议开启补光灯', action: { label: '开启补光', cmd: 'LIGHT,80' }, ago: 9.5 * 3600 * 1000, dur: 48 * 60000 },
      { key: 'HUMI_HI', level: 'minor', title: '湿度过高', value: 86, unit: '%', limit: 80, text: '建议开启风扇通风除湿', action: { label: '开启风扇', cmd: 'FAN,1' }, ago: 13 * 3600 * 1000, dur: 18 * 60000 }
    ];
    for (var i = 0; i < seed.length; i++) {
      var s = seed[i];
      var first = t - s.ago;
      state.alarms.push({
        id: 'seed_' + i, key: s.key, level: s.level, title: s.title,
        value: s.value, unit: s.unit, limit: s.limit, text: s.text, action: s.action,
        firstAt: first, lastAt: first + s.dur, clearedAt: s.dur ? first + s.dur : 0,
        status: s.dur ? 'cleared' : 'active', src: 'demo'
      });
    }
    saveAlarms();
  }

  // ---------------- 数据接入 ----------------
  function ingestStatus(raw, src, opts) {
    var st = parseStatus(raw);
    if (!st) return false;
    var t = nowMs();
    var firstReal = (src === 'real' && state.dataSource !== 'real');
    state.status = st;
    state.lastStatusAt = t;
    state.msgCount++;
    if (src === 'real') {
      state.lastRealAt = t;
      state.dataSource = 'real';
      if (state.demoRunning) stopDemoTimer();
      if (firstReal) log('sys', '已收到设备实时数据，切换为实时模式');
    }
    pushHistory(st, src);
    checkAlarms(st, src);
    notify();
    return true;
  }

  function checkWaiters(line) {
    for (var i = 0; i < waiters.length; i++) {
      var w = waiters[i];
      var hit = false;
      try { hit = w.pred(line); } catch (e) { hit = false; }
      if (hit) {
        waiters.splice(i, 1);
        clearTimeout(w.timer);
        w.resolve(line);
        return true;
      }
    }
    return false;
  }

  function ingestReply(payload) {
    var line = String(payload || '').trim();
    if (!line) return;
    state.msgCount++;
    state.lastMsgAt = nowMs();

    // 应答主题里也可能是 STATUS 查询结果
    if (line.indexOf('temp=') === 0) {
      ingestStatus(line, 'real', { quiet: true });
      return;
    }
    log('rx', line);
    if (line.indexOf('VER,') === 0) {
      state.fw = line.slice(4).trim();
    } else if (line.indexOf('PARAM,') === 0) {
      var map = parseParam(line);
      if (map) {
        for (var k in map) {
          if (Object.prototype.hasOwnProperty.call(map, k) && state.params[k] !== undefined) state.params[k] = map[k];
        }
      }
    } else if (line.indexOf('WIFI,') === 0) {
      var w = parseWifiLine(line);
      state.wifiSsid = w.ssid;
      state.wifiState = w.state;
      state.wifiFallback = w.fallback;
      if (w.state === 4) state.lastStatusAt = Math.max(state.lastStatusAt, nowMs());
    }
    checkWaiters(line);
    notify();
  }

  function ingestMessage(topic, payload) {
    state.lastMsgAt = nowMs();
    if (topic === state.cfg.topicStatus) {
      ingestStatus(payload, 'real', { quiet: false });
    } else if (topic === state.cfg.topicReply) {
      ingestReply(payload);
    }
  }

  // ---------------- MQTT 连接 ----------------
  var mqtt = null;

  function mqttInit() {
    if (!GH.MqttLite) return;
    if (mqtt) {
      try { mqtt.disconnect(); } catch (e) { /* ignore */ }
    }
    mqtt = new GH.MqttLite({
      host: state.cfg.host,
      port: Number(state.cfg.port) || 8083,
      path: state.cfg.path || '/mqtt',
      username: state.cfg.username,
      password: state.cfg.password,
      keepalive: Number(state.cfg.keepalive) || 60
    });
    mqtt.on('state', function (s, err) {
      state.mqttState = s;
      state.mqttError = err || '';
      if (s === 'online') {
        state.connectedAt = nowMs();
        log('sys', '云端 MQTT 已连接 ' + state.cfg.host + ':' + state.cfg.port);
      } else if (s === 'offline' && err) {
        if (state.dataSource === 'real' && nowMs() - state.lastRealAt > 20000) {
          // 设备长时间无数据，保留提示，由 app 层决定是否切演示
        }
        log('sys', '云端连接断开：' + err);
      }
      notify();
    });
    mqtt.on('connect', function () {
      mqtt.subscribe([state.cfg.topicStatus, state.cfg.topicReply]);
      // 连接后主动查询一次设备信息
      setTimeout(function () {
        if (state.mqttState === 'online') mqtt.publish(state.cfg.topicCmd, 'STATUS');
      }, 600);
    });
    mqtt.on('disconnect', function (err) {
      if (err) state.mqttError = err;
      notify();
    });
    mqtt.on('message', function (topic, payload) {
      ingestMessage(topic, payload);
    });
    mqtt.connect();
  }

  function connectMqtt(cfgOverride) {
    if (cfgOverride) {
      state.cfg = cfgOverride;
      writeJSON(CFG_KEY, cfgOverride);
    }
    mqttInit();
    notify();
  }

  function disconnectMqtt() {
    if (mqtt) mqtt.disconnect();
    state.mqttState = 'offline';
    state.mqttError = '';
    notify();
  }

  function saveCfg(patch) {
    for (var k in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, k)) state.cfg[k] = patch[k];
    }
    writeJSON(CFG_KEY, state.cfg);
  }

  // 周期性：在线且一段时间没有 status 就主动查询一次
  var pollTimer = setInterval(function () {
    if (state.mqttState !== 'online') return;
    if (nowMs() - state.lastStatusAt > 5000) {
      if (mqtt) mqtt.publish(state.cfg.topicCmd, 'STATUS');
    }
  }, 3000);

  // ---------------- 演示模式 ----------------
  function stopDemoTimer() {
    if (demo.timer) { clearInterval(demo.timer); demo.timer = null; }
    state.demoRunning = false;
  }

  function startDemo() {
    if (state.demoRunning) return;
    stopDemoTimer();
    state.demoRunning = true;
    state.dataSource = 'demo';
    if (!demo.m) demoModelReset();
    state.fw = 'GH-2026.12.28';
    state.wifiSsid = 'abcd';
    state.wifiState = 4;
    state.wifiFallback = 0;
    var push = function () {
      if (!state.demoRunning) return;
      demoStep();
      var st = demoStatus();
      state.status = st;
      state.lastStatusAt = nowMs();
      pushHistory(st, 'demo');
      checkAlarms(st, 'demo');
      notify();
    };
    push();
    demo.timer = setInterval(push, 2500);
  }

  function stopDemo() {
    stopDemoTimer();
    if (state.dataSource === 'demo') state.dataSource = state.lastRealAt ? 'real' : 'none';
    notify();
  }

  function setDemoEnabled(on) {
    state.demoEnabled = !!on;
    if (!on) stopDemo();
  }

  // ---------------- 命令队列 ----------------
  function enqueue(fn) {
    var p = cmdChain.then(fn, fn);
    cmdChain = p.then(function () {}, function () {});
    return p;
  }

  function waitReply(pred, timeout) {
    return new Promise(function (resolve, reject) {
      var w = { pred: pred, resolve: resolve, reject: reject, timer: null };
      w.timer = setTimeout(function () {
        var idx = waiters.indexOf(w);
        if (idx >= 0) waiters.splice(idx, 1);
        var err = new Error('设备应答超时');
        err.timeout = true;
        reject(err);
      }, timeout || 2500);
      waiters.push(w);
    });
  }

  function isOnline() { return state.mqttState === 'online'; }
  function isDemo() { return state.demoRunning; }

  // 演示模式下模拟设备应答
  function demoReplyFor(cmd) {
    var c = String(cmd || '').trim().toUpperCase();
    if (c.indexOf('STATUS') === 0) return 'STATUS_OK';
    if (c.indexOf('VER') === 0) return 'VER,' + (state.fw || 'GH-2026.12.28');
    if (c.indexOf('PARAM') === 0 || c.indexOf('GETP') === 0) {
      var s = 'PARAM';
      for (var i = 0; i < PARAM_META.length; i++) {
        var k = PARAM_META[i].key;
        s += ',' + k + '=' + state.params[k];
      }
      return s;
    }
    if (c.indexOf('WIFI?') === 0 || c.indexOf('GETWIFI') === 0) {
      return 'WIFI,' + (state.wifiSsid || 'abcd') + ',4,0';
    }
    return 'OK';
  }

  function demoApplyCmd(cmd) {
    var m = demo.m;
    if (!m) return;
    var c = String(cmd || '').trim().toUpperCase();
    var parts = c.split(/[ ,:=]+/);
    var op = parts[0], arg = parts[1];
    var setRelay = function (k) {
      if (arg === '1' || arg === 'ON' || arg === 'OPEN') m[k] = 1;
      else if (arg === '0' || arg === 'OFF' || arg === 'CLOSE') m[k] = 0;
    };
    if (op === 'PUMP') { m.mode = 'MANUAL'; setRelay('pump'); }
    else if (op === 'FAN') { m.mode = 'MANUAL'; setRelay('fan'); }
    else if (op === 'HEAT') { m.mode = 'MANUAL'; setRelay('heat'); }
    else if (op === 'LIGHT') {
      if (!arg || arg === '') m.light = m.light ? 0 : 1;
      else if (arg === 'AUTO' || arg === 'LUX') { m.lman = 0; }
      else {
        var v = Number(arg);
        if (!isNaN(v)) {
          m.mode = 'MANUAL';
          m.lman = 1;
          if (v <= 0) { m.light = 0; m.lightBri = 0; }
          else { m.light = 1; m.lightBri = Math.max(2, Math.min(100, v)); }
        }
      }
    } else if (op === 'CURTAIN') {
      if (arg === 'DEMO') m.demoCurtain = true;
      else if (arg === 'OPEN' || arg === 'UP' || arg === 'ON') m.curtain = 100;
      else if (arg === 'CLOSE' || arg === 'DOWN' || arg === 'OFF') m.curtain = 0;
      else { var cv = Number(arg); if (!isNaN(cv)) m.curtain = Math.max(0, Math.min(100, cv)); }
    } else if (op === 'MODE') {
      m.mode = (arg === 'AUTO' || arg === '1') ? 'AUTO' : 'MANUAL';
      if (m.mode === 'MANUAL') m.lman = 1;
    } else if (op === 'SET') {
      var name = parts[1], val = Number(parts[2]);
      if (name && !isNaN(val) && state.params[name] !== undefined) state.params[name] = val;
    } else if (op === 'DEFAULT') {
      state.params = JSON.parse(JSON.stringify(DEFAULT_PARAMS));
    } else if (op === 'WIFI') {
      // 模拟配网指令
      if (op === 'WIFI' && arg && parts[2] !== undefined) state.wifiSsid = arg;
    } else if (op === 'WIFIS' && parts[1]) {
      state._demoSsid = parts[1];
    } else if (op === 'WIFIEND') {
      if (state._demoSsid) state.wifiSsid = state._demoSsid;
    } else if (op === 'WIFIROLLBACK' || op === 'WIFIRST') {
      state.wifiSsid = 'abcd';
    }
  }

  // 发送控制命令并等待 OK/ERR 应答
  function sendCmd(cmd, opts) {
    opts = opts || {};
    return enqueue(function () {
      return new Promise(function (resolve, reject) {
        var c = String(cmd || '').trim();
        if (!c) { reject(new Error('命令为空')); return; }
        var demoMode = state.demoRunning;
        if (!demoMode && state.mqttState !== 'online') {
          reject(new Error('云端未连接：请检查网络或在系统设置里重新连接'));
          return;
        }
        if (!opts.quiet) log('tx', c);
        state.msgCount++;
        if (demoMode) {
          demoApplyCmd(c);
          if (!opts.quiet) log('rx', 'OK');
          notify();
          resolve('OK');
          return;
        }
        var p = waitReply(function (line) {
          return line === 'OK' || line.indexOf('ERR') === 0;
        }, opts.timeout || 1600);
        var ok = mqtt && mqtt.publish(state.cfg.topicCmd, c);
        if (!ok) { reject(new Error('发送失败，连接可能已断开')); return; }
        p.then(function (line) {
          if (line.indexOf('ERR') === 0) reject(new Error('设备返回 ' + line));
          else resolve(line);
        }, function (err) {
          // 回执超时：旧固件未发布 reply 主题时命令仍可能生效，交由调用方按状态确认
          if (err && err.timeout) resolve('NOACK');
          else reject(err);
        });
      });
    });
  }

  // 查询类命令：等待指定前缀的应答
  function query(cmd, prefix, timeout, opts) {
    opts = opts || {};
    return enqueue(function () {
      return new Promise(function (resolve, reject) {
        var c = String(cmd || '').trim();
        if (state.demoRunning) {
          if (!opts.quiet) log('tx', c);
          var r = demoReplyFor(c);
          if (!opts.quiet) log('rx', r);
          if (r.indexOf('PARAM,') === 0) {
            var map = parseParam(r);
            if (map) { for (var k in map) { if (state.params[k] !== undefined) state.params[k] = map[k]; } }
          }
          if (r.indexOf('VER,') === 0) state.fw = r.slice(4);
          if (r.indexOf('WIFI,') === 0) {
            var w = parseWifiLine(r);
            state.wifiSsid = w.ssid; state.wifiState = w.state; state.wifiFallback = w.fallback;
          }
          notify();
          resolve(r);
          return;
        }
        if (state.mqttState !== 'online') { reject(new Error('云端未连接')); return; }
        if (!opts.quiet) log('tx', c);
        var p = waitReply(function (line) {
          return line.indexOf(prefix) === 0;
        }, timeout || 2600);
        var ok = mqtt && mqtt.publish(state.cfg.topicCmd, c);
        if (!ok) { reject(new Error('发送失败')); return; }
        p.then(resolve, function (err) {
          if (err && err.timeout) reject(new Error('设备未应答（旧固件可能不支持回执，请先烧录新固件）'));
          else reject(err);
        });
      });
    });
  }

  // 终端用：只发不等（日志由 ingestReply 记录）
  function sendRaw(cmd) {
    var c = String(cmd || '').trim();
    if (!c) return false;
    log('tx', c);
    if (state.demoRunning) {
      demoApplyCmd(c);
      log('rx', demoReplyFor(c));
      notify();
      return true;
    }
    if (state.mqttState !== 'online') return false;
    return mqtt.publish(state.cfg.topicCmd, c);
  }

  // 静默查询当前状态（控制命令下发后立刻拉一次最新数据）
  function requestStatus() {
    if (state.demoRunning || state.mqttState !== 'online' || !mqtt) return;
    mqtt.publish(state.cfg.topicCmd, 'STATUS');
  }

  // ---------------- 业务操作 ----------------
  function setParam(key, value) {
    return sendCmd('SET,' + key + ',' + value).then(function (r) {
      if (r === 'NOACK') throw new Error('设备未返回应答，参数设置结果未确认');
      state.params[key] = Number(value);
      notify();
      return true;
    });
  }

  function saveParams() {
    return sendCmd('SAVE').then(function (r) {
      if (r === 'NOACK') throw new Error('设备未返回应答，保存结果未确认');
      return true;
    });
  }
  function readParams() {
    return query('PARAM', 'PARAM,').then(function (line) {
      var map = parseParam(line);
      if (map) {
        for (var k in map) { if (state.params[k] !== undefined) state.params[k] = map[k]; }
      }
      notify();
      return state.params;
    });
  }
  function readVersion() {
    return query('VER', 'VER,').then(function (line) { state.fw = line.slice(4).trim(); notify(); return state.fw; });
  }
  function readWifi() {
    return query('WIFI?', 'WIFI,').then(function (line) {
      var w = parseWifiLine(line);
      state.wifiSsid = w.ssid; state.wifiState = w.state; state.wifiFallback = w.fallback;
      notify();
      return w;
    });
  }
  function rollbackWifi() {
    return sendCmd('WIFIROLLBACK').then(function () { state.wifiSsid = 'abcd'; notify(); });
  }
  function syncTime() {
    var d = new Date();
    var s = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    return sendCmd('TIME ' + s).then(function (r) { return s; });
  }

  // 配网：WIFICLR -> WIFIS -> WIFIP 分块 -> WIFIEND，随后轮询 WIFI? 确认上线
  function provisionWifi(ssid, pass, onStep) {
    var s = String(ssid || '').trim();
    var p = String(pass || '');
    if (!s) return Promise.reject(new Error('请输入 WiFi 名称'));
    if (s.length > 32) return Promise.reject(new Error('WiFi 名称不能超过 32 个字符'));
    if (/[,\r\n]/.test(s)) return Promise.reject(new Error('WiFi 名称不能包含逗号或换行'));
    if (p.length > 0 && p.length < 8) return Promise.reject(new Error('WPA/WPA2 密码至少 8 位'));
    if (p.length > 64) return Promise.reject(new Error('密码不能超过 64 个字符'));
    if (!state.demoRunning && state.mqttState !== 'online') return Promise.reject(new Error('云端未连接，无法下发配网指令'));

    var steps = [];
    steps.push({ text: '清空暂存', cmd: 'WIFICLR' });
    steps.push({ text: '发送 WiFi 名称', cmd: 'WIFIS,' + s });
    if (p.length === 0) {
      steps.push({ text: '开放网络（无密码）', cmd: 'WIFIP,' });
    } else {
      for (var i = 0; i < p.length; i += 24) {
        steps.push({ text: '发送密码 ' + (i + 1) + '-' + Math.min(p.length, i + 24), cmd: 'WIFIP,' + p.slice(i, i + 24) });
      }
    }
    steps.push({ text: '保存并重连 WiFi', cmd: 'WIFIEND' });

    var stepIdx = 0;
    var total = steps.length;
    var report = function (idx, text) {
      if (onStep) onStep({ index: idx, total: total, text: text });
    };
    var runStep = function () {
      if (stepIdx >= total) return Promise.resolve({ compat: false });
      var st = steps[stepIdx];
      report(stepIdx + 1, st.text);
      return sendCmd(st.cmd, { quiet: false, timeout: 3000 }).then(function () {
        stepIdx++;
        return runStep();
      }, function (err) {
        var msg = (err && err.message) || '';
        if (stepIdx === 0 && msg.indexOf('ERR,CMD') >= 0) {
          // 旧固件不认识分块命令：回退单条 WIFI,ssid,pass
          report(1, '旧固件兼容模式：发送 WIFI,ssid,pass');
          return sendCmd('WIFI,' + s + ',' + p, { timeout: 3000 }).then(function () {
            return { compat: true };
          }, function (e2) {
            throw new Error('设备固件过旧，不支持配网（' + ((e2 && e2.message) || msg) + '），请烧录最新固件');
          });
        }
        throw err;
      });
    };

    return runStep().then(function (r) {
      if (state.demoRunning) {
        report(total, '演示模式：配网完成');
        state.wifiSsid = s;
        state.wifiState = 4;
        notify();
        return { ok: true, demo: true, compat: r.compat, ssid: s };
      }
      // 等待设备真正上线：轮询 WIFI? 状态
      return waitWifiOnline(s, onStep, total).then(function (res) {
        res.compat = r.compat;
        return res;
      });
    });
  }

  function waitWifiOnline(targetSsid, onStep, total) {
    var start = nowMs();
    var maxWait = 34000;
    var last = { state: null, fallback: 0 };
    return new Promise(function (resolve, reject) {
      var tick = function () {
        if (state.demoRunning) {
          resolve({ ok: true, ssid: targetSsid, demo: true });
          return;
        }
        if (state.mqttState !== 'online') {
          // 设备重连期间设备自身会短暂离线，但我们的 WebSocket 是连云端的不受影响；这里仅防云端断开
          if (nowMs() - start > maxWait) {
            reject(new Error('云端连接已断开，无法确认设备状态'));
            return;
          }
          setTimeout(tick, 2000);
          return;
        }
        query('WIFI?', 'WIFI,', 2500, { quiet: true }).then(function () {
          last.state = state.wifiState;
          last.fallback = state.wifiFallback;
          if (onStep) onStep({ index: total, total: total, text: '等待设备上线（' + (WIFI_STATE_TEXT[last.state] || '未知') + '）' });
          // 在线，或状态为 4
          if (state.wifiState === 4) {
            resolve({ ok: true, ssid: state.wifiSsid || targetSsid });
            return;
          }
          if (state.wifiFallback === 1) {
            reject(new Error('设备连不上该网络，已自动恢复到默认 WiFi（' + (state.wifiSsid || 'abcd') + '）'));
            return;
          }
          if (nowMs() - start > maxWait) {
            reject(new Error(wifiFailReason(last.state)));
            return;
          }
          setTimeout(tick, 2500);
        }, function () {
          if (nowMs() - start > maxWait) {
            reject(new Error(wifiFailReason(last.state)));
            return;
          }
          setTimeout(tick, 1500);
        });
      };
      setTimeout(tick, 1500);
    });
  }

  function wifiFailReason(st) {
    if (st === 5) return 'WiFi 连接失败：请确认是 2.4GHz + WPA2 网络、密码正确且信号良好';
    if (st === 6) return 'WiFi 已连上但 MQTT 失败：该网络可能无法访问外网或 1883 端口被限制';
    if (st === 2) return '设备一直停留在连接 WiFi 阶段，请检查密码/信号/是否为 5GHz 网络';
    if (st === 1) return 'ESP 模块无应答，请检查模块供电与接线';
    if (st === 3) return 'WiFi 已连上，正在连接 MQTT 服务器，请稍后重试';
    return '等待设备上线超时，请稍后在状态卡确认当前网络';
  }

  // ---------------- 决策与评分 ----------------
  function suitability(st, params) {
    if (!st) return { total: 0, items: [] };
    var P = params || state.params;
    var scoreRange = function (v, lo, hi, goodLo, goodHi, soft) {
      if (v === null || v === undefined) return 0;
      if (v >= goodLo && v <= goodHi) return 100;
      var d = v < goodLo ? (goodLo - v) : (v - goodHi);
      var s = 100 - (d / soft) * 100;
      return clamp(Math.round(s), 0, 100);
    };
    var items = [
      { key: 'temp', label: '温度', value: st.temp, unit: '℃', score: scoreRange(st.temp, P.TEMP_LO, P.TEMP_HI, 18, 28, 10) },
      { key: 'humi', label: '湿度', value: st.humi, unit: '%', score: scoreRange(st.humi, P.HUMI_LO, P.HUMI_HI, 50, 70, 25) },
      { key: 'soil', label: '土壤', value: st.soil, unit: '%', score: scoreRange(st.soil, P.SOIL_LO, P.SOIL_HI, 50, 70, 25) },
      { key: 'water', label: '水位', value: st.water, unit: '%', score: scoreRange(st.water, P.WATER_LO, P.WATER_HI, 45, 90, 30) },
      { key: 'lux', label: '光照', value: st.lux, unit: 'lx', score: scoreRange(st.lux, P.LIGHT_LO, P.LIGHT_HI, 3000, 15000, 6000) },
      { key: 'air', label: '空气', value: st.aqi, unit: 'AQI', score: st.aqi === null ? 0 : scoreRange(st.aqi, 0, 150, 0, 50, 80) }
    ];
    var sum = 0, wsum = 0;
    var weights = { temp: 1.2, humi: 1, soil: 1.3, water: 0.8, lux: 1, air: 0.8 };
    for (var i = 0; i < items.length; i++) { sum += items[i].score * weights[items[i].key]; wsum += weights[items[i].key]; }
    return { total: Math.round(sum / wsum), items: items };
  }

  function decide(st) {
    if (!st) return [];
    var P = state.params;
    var list = [];
    var add = function (level, title, text, action, metric, value, limit) {
      list.push({ level: level, title: title, text: text, action: action, metric: metric, value: value, limit: limit });
    };
    if (st.temp !== null) {
      if (st.temp > P.TEMP_HI - 1 && !st.fan) add('critical', '温度偏高', '当前 ' + st.temp + '℃ 接近/超过上限 ' + P.TEMP_HI + '℃，建议立即开启风扇降温。', { label: '开启风扇', cmd: 'FAN,1' }, 'temp', st.temp, P.TEMP_HI);
      else if (st.temp > P.TEMP_HI - 1 && st.fan) add('warning', '温度偏高（降温中）', '风扇已开启运行，当前 ' + st.temp + '℃，持续观察温度变化。', null, 'temp', st.temp, P.TEMP_HI);
      if (st.temp < P.TEMP_LO + 1 && !st.heat) add('critical', '温度偏低', '当前 ' + st.temp + '℃ 接近/低于下限 ' + P.TEMP_LO + '℃，建议开启加热棒保温。', { label: '开启加热', cmd: 'HEAT,1' }, 'temp', st.temp, P.TEMP_LO);
    }
    if (st.soil !== null) {
      if (st.soil < P.SOIL_LO + 3 && !st.pump) add('major', '土壤偏干', '土壤湿度 ' + st.soil + '% 低于下限附近（' + P.SOIL_LO + '%），建议开启水泵灌溉。', { label: '开启水泵', cmd: 'PUMP,1' }, 'soil', st.soil, P.SOIL_LO);
      else if (st.soil > P.SOIL_HI - 3 && st.pump) add('warning', '土壤过湿', '土壤湿度 ' + st.soil + '% 偏高且水泵正在运行，建议停止灌溉。', { label: '关闭水泵', cmd: 'PUMP,0' }, 'soil', st.soil, P.SOIL_HI);
    }
    if (st.humi !== null) {
      if (st.humi > P.HUMI_HI - 2 && !st.fan) add('warning', '湿度过高', '空气湿度 ' + st.humi + '% 偏高（上限 ' + P.HUMI_HI + '%），建议开启风扇通风除湿。', { label: '开启风扇', cmd: 'FAN,1' }, 'humi', st.humi, P.HUMI_HI);
      if (st.humi < P.HUMI_LO + 2) add('info', '空气偏干', '空气湿度 ' + st.humi + '% 低于下限附近（' + P.HUMI_LO + '%），可适当通风或喷淋增湿。', null, 'humi', st.humi, P.HUMI_LO);
    }
    if (st.lux !== null) {
      if (st.lux < P.LIGHT_LO && !st.light) add('warning', '光照不足', '当前光照 ' + st.lux + ' lx 低于下限 ' + P.LIGHT_LO + ' lx，建议开启补光灯。', { label: '开启补光 80%', cmd: 'LIGHT,80' }, 'lux', st.lux, P.LIGHT_LO);
      if (st.lux > P.LIGHT_HI && (st.curtain || 0) < 90 && st.lux > 15000) add('warning', '光照过强', '当前光照 ' + st.lux + ' lx，建议展开遮阳卷帘减少强光直射。', { label: '展开卷帘', cmd: 'CURTAIN,100' }, 'lux', st.lux, P.LIGHT_HI);
    }
    if (st.water !== null) {
      if (st.water < P.WATER_LO) add('major', '水箱水位偏低', '当前水位 ' + st.water + '% 低于下限 ' + P.WATER_LO + '%，请及时补水以免影响灌溉。', null, 'water', st.water, P.WATER_LO);
      else if (st.water >= P.WATER_HI) add('warning', '水位到达上限', '当前水位 ' + st.water + '%，报警触发，请留意溢水。', null, 'water', st.water, P.WATER_HI);
    }
    if (st.aqi !== null && st.aqi > 80) add('warning', '空气质量下降', '当前 AQI ' + st.aqi + '，建议开启风扇加强通风。', { label: '开启风扇', cmd: 'FAN,1' }, 'aqi', st.aqi, 100);
    if (st.co2 !== null && st.co2 > 1200) add('info', 'CO₂ 浓度偏高', '当前 CO₂ ' + st.co2 + ' ppm，建议通风换气。', { label: '开启风扇', cmd: 'FAN,1' }, 'co2', st.co2, 1500);
    if (!list.length) {
      add('ok', '环境状态良好', '各项环境指标均在适宜区间内，无需干预，系统将保持自动监测。', null, null, null, null);
    }
    var order = { critical: 0, major: 1, warning: 2, info: 3, ok: 4 };
    list.sort(function (a, b) { return order[a.level] - order[b.level]; });
    return list;
  }

  // ---------------- 查询/导出 ----------------
  function rangePoints(hours, srcFilter) {
    var to = nowMs();
    var from = hours > 0 ? to - hours * 3600 * 1000 : 0;
    var out = [];
    for (var i = 0; i < state.history.length; i++) {
      var p = state.history[i];
      if (p.t < from) continue;
      if (srcFilter && p.src !== srcFilter) continue;
      out.push(p);
    }
    return out;
  }

  function metricStats(key, pts) {
    var vals = [];
    for (var i = 0; i < pts.length; i++) {
      var v = pts[i][key];
      if (v !== null && v !== undefined && !isNaN(v)) vals.push(Number(v));
    }
    if (!vals.length) return { min: null, max: null, avg: null, count: 0 };
    var min = vals[0], max = vals[0], sum = 0;
    for (var j = 0; j < vals.length; j++) {
      if (vals[j] < min) min = vals[j];
      if (vals[j] > max) max = vals[j];
      sum += vals[j];
    }
    return { min: min, max: max, avg: sum / vals.length, count: vals.length };
  }

  function exportCsv() {
    var cols = ['time', 'temp', 'humi', 'lux', 'soil', 'water', 'co2', 'tvoc', 'hcho', 'voc', 'aqi', 'pump', 'fan', 'heat', 'light', 'lbri', 'curtain', 'src'];
    var lines = [cols.join(',')];
    for (var i = 0; i < state.history.length; i++) {
      var p = state.history[i];
      lines.push([fmtDateTime(p.t)].concat(cols.slice(1).map(function (c) {
        return p[c] === null || p[c] === undefined ? '' : p[c];
      })).join(','));
    }
    downloadFile('greenhouse_history_' + Date.now() + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  }

  function downloadFile(name, content, mime) {
    try {
      var blob = new Blob([content], { type: mime || 'application/octet-stream' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
      return true;
    } catch (e) { return false; }
  }

  function exportJson() {
    var data = {
      exportedAt: new Date().toISOString(),
      cfg: state.cfg,
      params: state.params,
      fw: state.fw,
      wifiSsid: state.wifiSsid,
      status: state.status,
      alarms: state.alarms,
      history: state.history
    };
    downloadFile('greenhouse_report_' + Date.now() + '.json', JSON.stringify(data, null, 2), 'application/json');
  }

  function clearHistory() {
    state.history = [];
    lastHistPush = 0;
    saveHistoryNow();
    notify();
  }

  function loadMoreDemoHistory() {
    // 若历史过少则补一段演示历史（仅用于展示）
    if (state.history.length >= 60) return false;
    state.history = genDemoHistory(nowMs(), 24);
    saveHistoryNow();
    notify();
    return true;
  }

  // 初始化：读取配置并连接
  function init() {
    ensureHistory();
    seedDemoAlarmsIfEmpty();
    log('sys', '系统初始化完成');
    connectMqtt();
  }

  GH.store = {
    state: state,
    METRICS: METRICS,
    PARAM_META: PARAM_META,
    DEFAULT_PARAMS: DEFAULT_PARAMS,
    ALARM_RULES: ALARM_RULES,
    WIFI_STATE_TEXT: WIFI_STATE_TEXT,
    DEFAULT_MQTT: DEFAULT_MQTT,
    subscribe: subscribe,
    init: init,
    notify: notify,
    parseStatus: parseStatus,
    parseParam: parseParam,
    parseWifiLine: parseWifiLine,
    ingestStatus: ingestStatus,
    ingestReply: ingestReply,
    ingestMessage: ingestMessage,
    connectMqtt: connectMqtt,
    disconnectMqtt: disconnectMqtt,
    saveCfg: saveCfg,
    isOnline: isOnline,
    isDemo: isDemo,
    startDemo: startDemo,
    stopDemo: stopDemo,
    setDemoEnabled: setDemoEnabled,
    sendCmd: sendCmd,
    query: query,
    sendRaw: sendRaw,
    requestStatus: requestStatus,
    setParam: setParam,
    saveParams: saveParams,
    readParams: readParams,
    readVersion: readVersion,
    readWifi: readWifi,
    rollbackWifi: rollbackWifi,
    syncTime: syncTime,
    provisionWifi: provisionWifi,
    suitability: suitability,
    decide: decide,
    alarmStats: alarmStats,
    ackAlarm: ackAlarm,
    clearAlarms: clearAlarms,
    rangePoints: rangePoints,
    metricStats: metricStats,
    exportCsv: exportCsv,
    exportJson: exportJson,
    clearHistory: clearHistory,
    loadMoreDemoHistory: loadMoreDemoHistory,
    genDemoHistory: genDemoHistory,
    demoApplyCmd: demoApplyCmd,
    fmtClock: fmtClock,
    fmtDateTime: fmtDateTime,
    downloadFile: downloadFile
  };
})(window);
