/* ECharts 图表层：统一深色主题 + 各视图图表构建函数 */
(function (global) {
  'use strict';
  var GH = global.GH = global.GH || {};

  var C = {
    text: '#a9c9bb', muted: '#6f9384', axis: 'rgba(120,190,160,.25)', split: 'rgba(120,190,160,.09)',
    green: '#3ce69c', cyan: '#35c9e8', amber: '#f5b942', orange: '#ff9f43', red: '#ff5c73', purple: '#a78bfa', blue: '#5ba8ff', brown: '#c58c5a'
  };
  var AXIS_LABEL = { color: '#7fa596', fontSize: 10, fontFamily: 'Consolas, "Microsoft YaHei", monospace' };
  var TOOLTIP = {
    trigger: 'axis', confine: true,
    backgroundColor: 'rgba(5,24,18,.95)', borderColor: 'rgba(60,230,156,.35)', borderWidth: 1,
    padding: [8, 12], textStyle: { color: '#dcf5e8', fontSize: 12 },
    axisPointer: { type: 'line', lineStyle: { color: 'rgba(60,230,156,.45)', type: 'dashed' } }
  };

  var pool = {};

  function hasEc() { return typeof global.echarts !== 'undefined' && global.echarts; }

  function ec(el) {
    if (!hasEc() || !el) return null;
    var id = el.id || (el.id = 'chart_' + Math.random().toString(36).slice(2));
    if (!pool[id] || pool[id].isDisposed()) {
      pool[id] = global.echarts.init(el);
    }
    return pool[id];
  }

  function set(el, opt) {
    var inst = ec(el);
    if (!inst) return;
    inst.setOption(opt, true);
  }

  function resizeAll() {
    for (var k in pool) {
      if (!Object.prototype.hasOwnProperty.call(pool, k)) continue;
      try { if (pool[k] && !pool[k].isDisposed()) pool[k].resize(); } catch (e) { /* ignore */ }
    }
  }

  function resizeView(root) {
    if (!root) return;
    var els = root.querySelectorAll('[data-chart]');
    for (var i = 0; i < els.length; i++) {
      var id = els[i].id;
      if (id && pool[id] && !pool[id].isDisposed()) {
        try { pool[id].resize(); } catch (e) { /* ignore */ }
      }
    }
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function labels(pts, spanH) {
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var d = new Date(pts[i].t);
      if (spanH > 36) out.push((d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + '时');
      else out.push(pad(d.getHours()) + ':' + pad(d.getMinutes()));
    }
    return out;
  }
  function scale(v, digits) {
    if (v === null || v === undefined || isNaN(v)) return '--';
    if (v >= 10000) return (v / 1000).toFixed(1) + 'k';
    return Number(v).toFixed(digits === undefined ? 0 : digits);
  }
  function grad(color, a1, a2) {
    return new global.echarts.graphic.LinearGradient(0, 0, 0, 1, [
      { offset: 0, color: hexA(color, a1 === undefined ? 0.32 : a1) },
      { offset: 1, color: hexA(color, a2 === undefined ? 0 : a2) }
    ]);
  }
  function hexA(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function emptyOpt(text) {
    return {
      graphic: [{
        type: 'text', left: 'center', top: 'middle',
        style: { text: text || '暂无数据', fill: '#5f8475', fontSize: 13, fontFamily: '"Microsoft YaHei", sans-serif' }
      }],
      xAxis: { show: false }, yAxis: { show: false }, series: []
    };
  }

  function baseGrid(o) {
    return Object.assign({ left: 42, right: 16, top: 30, bottom: 22, containLabel: false }, o || {});
  }
  function catAxis(data, opt) {
    return Object.assign({
      type: 'category', data: data, boundaryGap: true,
      axisLine: { lineStyle: { color: C.axis } }, axisTick: { show: false },
      axisLabel: Object.assign({ hideOverlap: true }, AXIS_LABEL)
    }, opt || {});
  }
  function valAxis(name, opt) {
    return Object.assign({
      type: 'value', name: name || '', nameTextStyle: { color: C.muted, fontSize: 10, padding: [0, 0, 0, -6] },
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: Object.assign({ formatter: function (v) { return scale(v); } }, AXIS_LABEL),
      splitLine: { lineStyle: { color: C.split } }
    }, opt || {});
  }

  // 抽取历史点某指标（过滤空值）
  function seriesOf(pts, key) {
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var v = pts[i][key];
      out.push(v === undefined ? null : v);
    }
    return out;
  }

  // ---------------- 总览 ----------------
  function trendTempHumi(el, pts, params) {
    if (!el) return;
    if (!pts || pts.length < 2) { set(el, emptyOpt('等待采集数据…')); return; }
    var span = (pts[pts.length - 1].t - pts[0].t) / 3600000;
    var P = params || GH.store.state.params;
    set(el, {
      tooltip: Object.assign({}, TOOLTIP, {
        formatter: function (arr) {
          if (!arr || !arr.length) return '';
          var s = arr[0].axisValue;
          for (var i = 0; i < arr.length; i++) {
            s += '<br/>' + arr[i].marker + arr[i].seriesName + '：<b>' + arr[i].data + (arr[i].seriesName === '温度' ? ' ℃' : ' %') + '</b>';
          }
          return s;
        }
      }),
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 4, itemGap: 14, textStyle: { color: '#9dbfb0', fontSize: 11 } },
      grid: baseGrid({ left: 36, right: 38, top: 28, bottom: 22 }),
      xAxis: catAxis(labels(pts, span), { boundaryGap: false }),
      yAxis: [
        valAxis('℃', { min: function (v) { return Math.floor(v.min - 2); }, max: function (v) { return Math.ceil(v.max + 2); }, splitNumber: 3 }),
        valAxis('%', { min: 0, max: 100, splitNumber: 3, splitLine: { show: false } })
      ],
      series: [
        {
          name: '温度', type: 'line', smooth: true, showSymbol: false, data: seriesOf(pts, 'temp'),
          lineStyle: { width: 2, color: C.orange }, itemStyle: { color: C.orange },
          areaStyle: { color: grad(C.orange, 0.28, 0) }
        },
        {
          name: '湿度', type: 'line', smooth: true, showSymbol: false, yAxisIndex: 1, data: seriesOf(pts, 'humi'),
          lineStyle: { width: 2, color: C.cyan }, itemStyle: { color: C.cyan },
          areaStyle: { color: grad(C.cyan, 0.18, 0) }
        }
      ]
    });
  }

  function luxBar(el, pts, params) {
    if (!el) return;
    if (!pts || pts.length < 2) { set(el, emptyOpt('等待采集数据…')); return; }
    // 按 30 分钟聚合平均光照
    var buckets = {};
    for (var i = 0; i < pts.length; i++) {
      if (pts[i].lux === null || pts[i].lux === undefined) continue;
      var b = Math.floor(pts[i].t / (30 * 60000));
      if (!buckets[b]) buckets[b] = { sum: 0, n: 0 };
      buckets[b].sum += pts[i].lux; buckets[b].n++;
    }
    var keys = Object.keys(buckets).map(Number).sort(function (a, b) { return a - b; });
    if (keys.length > 30) keys = keys.slice(keys.length - 30);
    var xs = [], ys = [];
    for (var j = 0; j < keys.length; j++) {
      var d = new Date(keys[j] * 30 * 60000);
      xs.push(pad(d.getHours()) + ':' + pad(d.getMinutes()));
      ys.push(Math.round(buckets[keys[j]].sum / buckets[keys[j]].n));
    }
    set(el, {
      tooltip: Object.assign({}, TOOLTIP, {
        formatter: function (arr) {
          if (!arr || !arr.length) return '';
          return arr[0].axisValue + '<br/>' + arr[0].marker + '平均光照：<b>' + arr[0].data + ' lx</b>';
        }
      }),
      grid: baseGrid({ left: 42, right: 12, top: 18, bottom: 22 }),
      xAxis: catAxis(xs),
      yAxis: valAxis('lx', { splitNumber: 3 }),
      series: [{
        type: 'bar', data: ys, barMaxWidth: 9,
        itemStyle: {
          borderRadius: [3, 3, 0, 0],
          color: new global.echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: '#ffe08a' }, { offset: 1, color: 'rgba(245,185,66,.2)' }
          ])
        }
      }]
    });
  }

  // 空气质量维度评分（0~100）
  function airScores(st) {
    var clamp = function (v) { return Math.max(0, Math.min(100, v)); };
    var co2 = st.co2 === null || st.co2 === undefined ? 0 : clamp(100 - Math.max(0, st.co2 - 400) / 16);
    var tvoc = st.tvoc === null || st.tvoc === undefined ? 0 : clamp(100 - Math.max(0, st.tvoc - 0.2) * 110);
    var hcho = st.hcho === null || st.hcho === undefined ? 0 : clamp(100 - Math.max(0, st.hcho - 0.02) * 1100);
    var voc = st.voc === null || st.voc === undefined ? 0 : clamp(100 - Math.max(0, st.voc - 0.2) * 110);
    var aqi = st.aqi === null || st.aqi === undefined ? 0 : clamp(100 - Math.max(0, st.aqi - 20) * 1.1);
    return [Math.round(co2), Math.round(tvoc), Math.round(hcho), Math.round(voc), Math.round(aqi)];
  }

  function airRadar(el, st, opts) {
    if (!el) return;
    if (!st) { set(el, emptyOpt('暂无空气数据')); return; }
    var compact = opts && opts.compact;
    set(el, {
      tooltip: {
        trigger: 'item', confine: true,
        backgroundColor: 'rgba(5,24,18,.95)', borderColor: 'rgba(60,230,156,.35)', borderWidth: 1,
        textStyle: { color: '#dcf5e8', fontSize: 12 }
      },
      radar: {
        center: ['50%', compact ? '56%' : '53%'], radius: compact ? '60%' : '66%',
        indicator: [
          { name: 'CO₂', max: 100 }, { name: 'TVOC', max: 100 }, { name: '甲醛', max: 100 },
          { name: 'VOC', max: 100 }, { name: 'AQI', max: 100 }
        ],
        axisName: { color: '#9dbfb0', fontSize: compact ? 10 : 11 },
        axisLine: { lineStyle: { color: 'rgba(120,190,160,.22)' } },
        splitLine: { lineStyle: { color: 'rgba(120,190,160,.16)' } },
        splitArea: { areaStyle: { color: ['rgba(20,80,60,.12)', 'rgba(8,40,30,.16)'] } }
      },
      series: [{
        type: 'radar', symbol: 'circle', symbolSize: 4,
        data: [{
          value: airScores(st), name: '空气质量评分',
          lineStyle: { color: C.green, width: 2 },
          itemStyle: { color: '#b9ffd9' },
          areaStyle: { color: hexA(C.green, 0.24) }
        }]
      }]
    });
  }

  // ---------------- 环境监测 ----------------
  function envMain(el, pts, key, meta, params) {
    if (!el) return;
    if (!pts || pts.length < 2) { set(el, emptyOpt('等待采集数据…')); return; }
    var P = params || GH.store.state.params;
    var span = (pts[pts.length - 1].t - pts[0].t) / 3600000;
    var data = seriesOf(pts, key);
    var color = meta.color || C.green;
    var grid = { left: 50, right: 20, top: 34, bottom: 24 };
    var opt = {
      tooltip: Object.assign({}, TOOLTIP, {
        formatter: function (arr) {
          if (!arr || !arr.length) return '';
          var v = arr[0].data;
          return arr[0].axisValue + '<br/>' + arr[0].marker + meta.label + '：<b>' + (v === null || v === undefined ? '--' : v) + ' ' + meta.unit + '</b>';
        }
      }),
      grid: grid,
      xAxis: catAxis(labels(pts, span), { boundaryGap: false }),
      yAxis: valAxis(meta.unit, {
        scale: key !== 'humi' && key !== 'lux' && key !== 'soil' && key !== 'water',
        splitNumber: 4
      }),
      series: [{
        name: meta.label, type: 'line', smooth: true, showSymbol: false, connectNulls: true, data: data,
        lineStyle: { width: 2.4, color: color }, itemStyle: { color: color },
        areaStyle: { color: grad(color, 0.3, 0.01) },
        markLine: {}
      }]
    };
    // 阈值参考线
    var loKey = null, hiKey = null;
    var map = { temp: ['TEMP_HI', 'TEMP_LO'], humi: ['HUMI_HI', 'HUMI_LO'], soil: ['SOIL_HI', 'SOIL_LO'], water: ['WATER_HI', 'WATER_LO'], lux: ['LIGHT_HI', 'LIGHT_LO'] };
    if (map[key]) {
      loKey = map[key][0]; hiKey = map[key][1];
      opt.series[0].markLine = {
        symbol: 'none', silent: true,
        label: { color: 'rgba(220,245,232,.75)', fontSize: 10, formatter: '{b}', position: 'insideEndTop' },
        lineStyle: { type: 'dashed', width: 1 },
        data: [
          { yAxis: P[loKey], name: '上限 ' + P[loKey], lineStyle: { color: hexA(C.red, 0.55) }, label: { formatter: '上限 ' + P[loKey], color: hexA(C.red, 0.85), position: 'insideEndTop' } },
          { yAxis: P[hiKey], name: '下限 ' + P[hiKey], lineStyle: { color: hexA(C.cyan, 0.5) }, label: { formatter: '下限 ' + P[hiKey], color: hexA(C.cyan, 0.85), position: 'insideEndBottom' } }
        ]
      };
      if (key === 'temp' && P.TEMP_LO > P.TEMP_HI) {
        opt.series[0].markLine.data[0].yAxis = P.TEMP_LO;
        opt.series[0].markLine.data[1].yAxis = P.TEMP_HI;
      }
      if (key === 'temp') {
        opt.series[0].markLine.data[0].label.formatter = '上限 ' + P.TEMP_HI;
        opt.series[0].markLine.data[1].label.formatter = '下限 ' + P.TEMP_LO;
      }
    }
    set(el, opt);
  }

  // 4 个空气仪表（一个容器多个 gauge）
  function airGauges(el, st) {
    if (!el) return;
    if (!st) { set(el, emptyOpt('暂无空气数据')); return; }
    var defs = [
      { key: 'co2', name: 'CO₂ 浓度', unit: 'ppm', max: 2000, color: C.purple, pos: ['25%', '28%'], val: st.co2 },
      { key: 'tvoc', name: 'TVOC', unit: 'mg/m³', max: 2, color: C.amber, pos: ['75%', '28%'], val: st.tvoc },
      { key: 'hcho', name: '甲醛', unit: 'mg/m³', max: 0.3, color: C.red, pos: ['25%', '78%'], val: st.hcho },
      { key: 'aqi', name: '空气质量 AQI', unit: 'AQI', max: 150, color: C.green, pos: ['75%', '78%'], val: st.aqi }
    ];
    var series = [];
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      var v = d.val === null || d.val === undefined ? 0 : d.val;
      series.push({
        type: 'gauge', center: d.pos, radius: '40%', startAngle: 215, endAngle: -35, min: 0, max: d.max,
        splitNumber: 3, progress: { show: true, width: 7, roundCap: true, itemStyle: { color: d.color } },
        axisLine: { roundCap: true, lineStyle: { width: 7, color: [[1, 'rgba(120,190,160,.14)']] } },
        axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, pointer: { show: false }, anchor: { show: false },
        title: { offsetCenter: [0, '76%'], color: '#8fb2a3', fontSize: 11 },
        detail: {
          offsetCenter: [0, '8%'], valueAnimation: true, color: '#eafff5',
          fontSize: 19, fontWeight: 700, fontFamily: 'Bahnschrift, Consolas, monospace',
          formatter: function (val) {
            var digits = d.max <= 1 ? 2 : (d.max <= 3 ? 1 : 0);
            return (val === 0 && (d.val === null || d.val === undefined) ? '--' : Number(val).toFixed(digits)) + ' ' + d.unit;
          }
        },
        data: [{ value: v, name: d.name }]
      });
    }
    set(el, { series: series });
  }

  function sensorHealth(el, st) {
    if (!el) return;
    if (!st) { set(el, emptyOpt('暂无传感器数据')); return; }
    var keys = ['temp', 'humi', 'lux', 'tvoc', 'co2', 'hcho', 'voc', 'aqi', 'soil', 'water'];
    var ok = 0;
    for (var i = 0; i < keys.length; i++) if (st[keys[i]] !== null && st[keys[i]] !== undefined) ok++;
    var bad = keys.length - ok;
    set(el, {
      tooltip: { trigger: 'item', confine: true, backgroundColor: 'rgba(5,24,18,.95)', borderColor: 'rgba(60,230,156,.35)', borderWidth: 1, textStyle: { color: '#dcf5e8', fontSize: 12 } },
      title: {
        text: ok + '/' + keys.length, subtext: '传感数据正常', left: 'center', top: '34%',
        textStyle: { color: '#eafff5', fontSize: 24, fontWeight: 700, fontFamily: 'Bahnschrift, Consolas, monospace' },
        subtextStyle: { color: '#8fb2a3', fontSize: 11 }, itemGap: 4
      },
      series: [{
        type: 'pie', radius: ['64%', '82%'], center: ['50%', '50%'], avoidLabelOverlap: false, label: { show: false }, labelLine: { show: false },
        data: [
          { value: ok, name: '正常', itemStyle: { color: new global.echarts.graphic.LinearGradient(0, 0, 1, 1, [{ offset: 0, color: '#5ff5b8' }, { offset: 1, color: '#1d9e6c' }]) } },
          { value: bad, name: '无数据', itemStyle: { color: 'rgba(120,190,160,.16)' } }
        ]
      }]
    });
  }

  // ---------------- 设备控制 / 总览：运行占比 ----------------
  function runtimeDonut(el, pts) {
    if (!el) return;
    if (!pts || pts.length < 2) { set(el, emptyOpt('暂无运行数据')); return; }
    var devs = [
      { key: 'pump', name: '水泵', color: C.cyan },
      { key: 'fan', name: '风扇', color: C.green },
      { key: 'heat', name: '加热棒', color: C.orange },
      { key: 'light', name: '补光灯', color: C.amber }
    ];
    var n = pts.length;
    var total = 0, data = [];
    for (var i = 0; i < devs.length; i++) {
      var on = 0;
      for (var j = 0; j < n; j++) if (pts[j][devs[i].key]) on++;
      var pct = Math.round(on / n * 100);
      total += pct;
      data.push({ name: devs[i].name, value: pct, itemStyle: { color: devs[i].color } });
    }
    data.push({ name: '停机', value: Math.max(0, 400 - total), itemStyle: { color: 'rgba(120,190,160,.12)' } });
    set(el, {
      tooltip: { trigger: 'item', confine: true, formatter: '{b}：{c}%（按采样占比）', backgroundColor: 'rgba(5,24,18,.95)', borderColor: 'rgba(60,230,156,.35)', borderWidth: 1, textStyle: { color: '#dcf5e8', fontSize: 12 } },
      legend: { orient: 'vertical', right: 4, top: 'middle', itemWidth: 9, itemHeight: 9, itemGap: 10, textStyle: { color: '#9dbfb0', fontSize: 11 } },
      series: [{
        type: 'pie', radius: ['54%', '76%'], center: ['32%', '50%'], padAngle: 2,
        itemStyle: { borderRadius: 4 },
        label: { show: false }, labelLine: { show: false }, data: data
      }],
      graphic: [{
        type: 'text', left: '32%', top: 'middle', style: { text: '运行\n占比', fill: '#8fb2a3', fontSize: 11, align: 'center', lineHeight: 15 }
      }]
    });
  }

  // ---------------- 数据分析 ----------------
  function analysisMain(el, pts, key, meta, params) {
    if (!el) return;
    if (!pts || pts.length < 2) { set(el, emptyOpt('暂无历史数据')); return; }
    var P = params || GH.store.state.params;
    var span = (pts[pts.length - 1].t - pts[0].t) / 3600000;
    var data = seriesOf(pts, key);
    var color = meta.color || C.green;
    var markData = [];
    var map = { temp: ['TEMP_HI', 'TEMP_LO'], humi: ['HUMI_HI', 'HUMI_LO'], soil: ['SOIL_HI', 'SOIL_LO'], water: ['WATER_HI', 'WATER_LO'], lux: ['LIGHT_HI', 'LIGHT_LO'] };
    if (map[key]) {
      markData.push({ yAxis: P[map[key][1]], name: '上限', lineStyle: { color: hexA(C.red, 0.55), type: 'dashed' }, label: { formatter: '上限 ' + P[map[key][1]], color: hexA(C.red, 0.85), position: 'insideEndTop' } });
      markData.push({ yAxis: P[map[key][0]], name: '下限', lineStyle: { color: hexA(C.cyan, 0.5), type: 'dashed' }, label: { formatter: '下限 ' + P[map[key][0]], color: hexA(C.cyan, 0.85), position: 'insideEndBottom' } });
    }
    set(el, {
      tooltip: Object.assign({}, TOOLTIP, {
        formatter: function (arr) {
          if (!arr || !arr.length) return '';
          var v = arr[0].data;
          return arr[0].axisValue + '<br/>' + arr[0].marker + meta.label + '：<b>' + (v === null || v === undefined ? '--' : v) + ' ' + meta.unit + '</b>';
        }
      }),
      grid: { left: 52, right: 24, top: 30, bottom: 42 },
      xAxis: catAxis(labels(pts, span), { boundaryGap: false }),
      yAxis: valAxis(meta.unit, { scale: !map[key] && key !== 'humi', splitNumber: 4 }),
      dataZoom: [
        { type: 'inside', start: 0, end: 100 },
        { type: 'slider', height: 12, bottom: 2, borderColor: 'rgba(120,190,160,.2)', backgroundColor: 'rgba(8,34,26,.6)', fillerColor: 'rgba(60,230,156,.14)', handleStyle: { color: '#3ce69c' }, textStyle: { color: '#6f9384', fontSize: 10 }, dataBackground: { lineStyle: { color: 'rgba(60,230,156,.3)' }, areaStyle: { color: 'rgba(60,230,156,.08)' } } }
      ],
      series: [{
        name: meta.label, type: 'line', smooth: true, showSymbol: false, connectNulls: true, data: data,
        lineStyle: { width: 2.4, color: color }, itemStyle: { color: color },
        areaStyle: { color: grad(color, 0.32, 0.01) },
        markPoint: {
          symbolSize: 42, label: { color: '#06231a', fontSize: 10, fontWeight: 700, formatter: function (p) { return scale(p.value, 1); } },
          data: [
            { type: 'max', name: '最大', itemStyle: { color: '#ffcf5c' } },
            { type: 'min', name: '最小', itemStyle: { color: '#5fd8ff' } }
          ]
        },
        markLine: {
          symbol: 'none', silent: true, data: markData,
          label: { color: 'rgba(220,245,232,.75)', fontSize: 10 }
        }
      }]
    });
  }

  function analysisMix(el, pts) {
    if (!el) return;
    if (!pts || pts.length < 2) { set(el, emptyOpt('暂无历史数据')); return; }
    // 30 分钟聚合：光照（均值柱）+ 温度（均值线）
    var buckets = {};
    for (var i = 0; i < pts.length; i++) {
      var b = Math.floor(pts[i].t / (30 * 60000));
      if (!buckets[b]) buckets[b] = { lux: 0, ln: 0, temp: 0, tn: 0 };
      if (pts[i].lux !== null && pts[i].lux !== undefined) { buckets[b].lux += pts[i].lux; buckets[b].ln++; }
      if (pts[i].temp !== null && pts[i].temp !== undefined) { buckets[b].temp += pts[i].temp; buckets[b].tn++; }
    }
    var keys = Object.keys(buckets).map(Number).sort(function (a, b) { return a - b; });
    if (keys.length > 28) keys = keys.slice(keys.length - 28);
    var xs = [], lux = [], temp = [];
    for (var j = 0; j < keys.length; j++) {
      var d = new Date(keys[j] * 30 * 60000);
      xs.push(pad(d.getHours()) + ':' + pad(d.getMinutes()));
      var bk = buckets[keys[j]];
      lux.push(bk.ln ? Math.round(bk.lux / bk.ln) : 0);
      temp.push(bk.tn ? Math.round(bk.temp / bk.tn * 10) / 10 : null);
    }
    set(el, {
      tooltip: TOOLTIP,
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 4, itemGap: 14, textStyle: { color: '#9dbfb0', fontSize: 11 } },
      grid: { left: 48, right: 40, top: 28, bottom: 22 },
      xAxis: catAxis(xs),
      yAxis: [
        valAxis('lx', { splitNumber: 3 }),
        valAxis('℃', { splitNumber: 3, splitLine: { show: false } })
      ],
      series: [
        {
          name: '光照', type: 'bar', data: lux, barMaxWidth: 9,
          itemStyle: { borderRadius: [3, 3, 0, 0], color: new global.echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(255,214,102,.95)' }, { offset: 1, color: 'rgba(245,185,66,.18)' }]) }
        },
        {
          name: '温度', type: 'line', yAxisIndex: 1, smooth: true, showSymbol: false, data: temp,
          lineStyle: { width: 2, color: C.orange }, itemStyle: { color: C.orange }
        }
      ]
    });
  }

  function analysisHist(el, pts, key, meta) {
    if (!el) return;
    var vals = [];
    for (var i = 0; i < (pts || []).length; i++) {
      var v = pts[i][key];
      if (v !== null && v !== undefined && !isNaN(v)) vals.push(Number(v));
    }
    if (vals.length < 3) { set(el, emptyOpt('暂无足够数据')); return; }
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max - min < 1e-6) max = min + 1;
    var n = 8, step = (max - min) / n;
    var counts = new Array(n).fill(0), xs = [];
    for (var j = 0; j < n; j++) xs.push(scale(min + step * j, 1) + '~' + scale(min + step * (j + 1), 1));
    for (var k = 0; k < vals.length; k++) {
      var idx = Math.floor((vals[k] - min) / step);
      if (idx >= n) idx = n - 1;
      if (idx < 0) idx = 0;
      counts[idx]++;
    }
    set(el, {
      tooltip: Object.assign({}, TOOLTIP, {
        formatter: function (arr) {
          if (!arr || !arr.length) return '';
          return arr[0].axisValue + ' ' + meta.unit + '<br/>' + arr[0].marker + '采样点：<b>' + arr[0].data + '</b>';
        }
      }),
      grid: { left: 34, right: 14, top: 26, bottom: 30 },
      xAxis: catAxis(xs, { axisLabel: Object.assign({}, AXIS_LABEL, { rotate: 26, fontSize: 9, hideOverlap: true }) }),
      yAxis: valAxis('点', { splitNumber: 3, minInterval: 1 }),
      series: [{
        type: 'bar', data: counts, barMaxWidth: 18,
        itemStyle: {
          borderRadius: [4, 4, 0, 0],
          color: new global.echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: meta.color || C.green }, { offset: 1, color: hexA(meta.color || '#3ce69c', 0.18) }])
        }
      }]
    });
  }

  function suitRadar(el, suit) {
    if (!el) return;
    if (!suit || !suit.items || !suit.items.length) { set(el, emptyOpt('暂无评分数据')); return; }
    set(el, {
      tooltip: {
        trigger: 'item', confine: true,
        backgroundColor: 'rgba(5,24,18,.95)', borderColor: 'rgba(60,230,156,.35)', borderWidth: 1, textStyle: { color: '#dcf5e8', fontSize: 12 },
        formatter: function () {
          var s = '';
          for (var i = 0; i < suit.items.length; i++) s += (i ? '<br/>' : '') + suit.items[i].label + '：<b>' + suit.items[i].score + '</b> 分';
          return s;
        }
      },
      radar: {
        center: ['50%', '53%'], radius: '66%',
        indicator: suit.items.map(function (it) { return { name: it.label, max: 100 }; }),
        axisName: { color: '#a9c9bb', fontSize: 11 },
        axisLine: { lineStyle: { color: 'rgba(120,190,160,.22)' } },
        splitLine: { lineStyle: { color: 'rgba(120,190,160,.16)' } },
        splitArea: { areaStyle: { color: ['rgba(20,80,60,.14)', 'rgba(8,40,30,.18)'] } }
      },
      series: [{
        type: 'radar', symbol: 'circle', symbolSize: 4,
        data: [{
          value: suit.items.map(function (it) { return it.score; }), name: '适宜度',
          lineStyle: { color: C.green, width: 2 }, itemStyle: { color: '#b9ffd9' },
          areaStyle: { color: hexA(C.green, 0.26) }
        }]
      }]
    });
  }

  function analysisAir(el, pts) {
    if (!el) return;
    if (!pts || pts.length < 2) { set(el, emptyOpt('暂无空气数据')); return; }
    var span = (pts[pts.length - 1].t - pts[0].t) / 3600000;
    set(el, {
      tooltip: TOOLTIP,
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 4, itemGap: 14, textStyle: { color: '#9dbfb0', fontSize: 11 } },
      grid: { left: 46, right: 38, top: 28, bottom: 22 },
      xAxis: catAxis(labels(pts, span), { boundaryGap: false }),
      yAxis: [
        valAxis('ppm', { splitNumber: 3 }),
        valAxis('AQI', { splitNumber: 3, splitLine: { show: false } })
      ],
      series: [
        {
          name: 'CO₂', type: 'line', smooth: true, showSymbol: false, connectNulls: true, data: seriesOf(pts, 'co2'),
          lineStyle: { width: 2, color: C.purple }, itemStyle: { color: C.purple }, areaStyle: { color: grad(C.purple, 0.22, 0) }
        },
        {
          name: 'AQI', type: 'line', yAxisIndex: 1, smooth: true, showSymbol: false, connectNulls: true, data: seriesOf(pts, 'aqi'),
          lineStyle: { width: 2, color: C.green }, itemStyle: { color: C.green }
        }
      ]
    });
  }

  // ---------------- 告警中心 ----------------
  function alarmLevelDonut(el, alarms) {
    if (!el) return;
    var active = (alarms || []).filter(function (a) { return a.status === 'active'; });
    var n = { critical: 0, major: 0, minor: 0 };
    for (var i = 0; i < active.length; i++) n[active[i].level] = (n[active[i].level] || 0) + 1;
    var total = active.length;
    set(el, {
      tooltip: { trigger: 'item', confine: true, backgroundColor: 'rgba(5,24,18,.95)', borderColor: 'rgba(60,230,156,.35)', borderWidth: 1, textStyle: { color: '#dcf5e8', fontSize: 12 } },
      title: {
        text: String(total), subtext: '活动告警', left: 'center', top: '35%',
        textStyle: { color: '#eafff5', fontSize: 26, fontWeight: 700, fontFamily: 'Bahnschrift, Consolas, monospace' },
        subtextStyle: { color: '#8fb2a3', fontSize: 11 }, itemGap: 2
      },
      series: [{
        type: 'pie', radius: ['62%', '82%'], center: ['50%', '50%'], padAngle: 2,
        itemStyle: { borderRadius: 5 }, label: { show: false }, labelLine: { show: false },
        data: [
          { value: n.critical || 0, name: '严重', itemStyle: { color: '#ff5c73' } },
          { value: n.major || 0, name: '重要', itemStyle: { color: '#f5b942' } },
          { value: n.minor || 0, name: '一般', itemStyle: { color: '#35c9e8' } }
        ].filter(function (d) { return d.value > 0; }).concat(total === 0 ? [{ value: 1, name: '无告警', itemStyle: { color: 'rgba(120,190,160,.18)' }, tooltip: { show: false } }] : [])
      }]
    });
  }

  function alarmTypeBar(el, alarms) {
    if (!el) return;
    var map = {};
    for (var i = 0; i < (alarms || []).length; i++) {
      map[alarms[i].title] = (map[alarms[i].title] || 0) + 1;
    }
    var arr = Object.keys(map).map(function (k) { return { name: k, value: map[k] }; });
    arr.sort(function (a, b) { return b.value - a.value; });
    arr = arr.slice(0, 6);
    if (!arr.length) { set(el, emptyOpt('暂无告警记录')); return; }
    arr.reverse();
    set(el, {
      tooltip: Object.assign({}, TOOLTIP, {
        formatter: function (params) {
          if (!params || !params.length) return '';
          return params[0].name + '：<b>' + params[0].value + ' 次</b>';
        }
      }),
      grid: { left: 86, right: 26, top: 10, bottom: 18 },
      xAxis: valAxis('', { minInterval: 1, splitNumber: 4 }),
      yAxis: catAxis(arr.map(function (a) { return a.name; }), { axisLabel: Object.assign({}, AXIS_LABEL, { color: '#a9c9bb', fontSize: 11 }) }),
      series: [{
        type: 'bar', data: arr.map(function (a) { return a.value; }), barMaxWidth: 11,
        itemStyle: {
          borderRadius: [0, 4, 4, 0],
          color: new global.echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: 'rgba(247,184,75,.35)' }, { offset: 1, color: '#f5b942' }])
        }
      }]
    });
  }

  function alarmTrendBar(el, alarms) {
    if (!el) return;
    var now = Date.now();
    var start = now - 24 * 3600000;
    var buckets = new Array(24).fill(0), xs = [];
    var h0 = new Date(start);
    for (var i = 0; i < 24; i++) {
      var hh = new Date(start + i * 3600000).getHours();
      xs.push(pad(hh) + ':00');
    }
    for (var j = 0; j < (alarms || []).length; j++) {
      var t = alarms[j].firstAt;
      if (t < start || t > now) continue;
      var idx = Math.floor((t - start) / 3600000);
      if (idx >= 0 && idx < 24) buckets[idx]++;
    }
    set(el, {
      tooltip: Object.assign({}, TOOLTIP, {
        formatter: function (params) {
          if (!params || !params.length) return '';
          return params[0].axisValue + ' 时段<br/>告警数：<b>' + params[0].value + ' 条</b>';
        }
      }),
      grid: { left: 34, right: 14, top: 20, bottom: 24 },
      xAxis: catAxis(xs, { axisLabel: Object.assign({}, AXIS_LABEL, { fontSize: 9 }) }),
      yAxis: valAxis('', { minInterval: 1, splitNumber: 3 }),
      series: [{
        type: 'bar', data: buckets, barMaxWidth: 8,
        itemStyle: {
          borderRadius: [3, 3, 0, 0],
          color: new global.echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#ff8a9a' }, { offset: 1, color: 'rgba(255,92,115,.18)' }])
        }
      }]
    });
  }

  // ---------------- 智能决策 ----------------
  function suitGauge(el, total) {
    if (!el) return;
    var v = total === null || total === undefined ? 0 : total;
    set(el, {
      series: [{
        type: 'gauge', startAngle: 220, endAngle: -40, min: 0, max: 100, radius: '88%', center: ['50%', '54%'],
        progress: { show: true, width: 14, roundCap: true, itemStyle: { color: new global.echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: '#35c9e8' }, { offset: 0.55, color: '#3ce69c' }, { offset: 1, color: '#d8ff6e' }]) } },
        axisLine: { roundCap: true, lineStyle: { width: 14, color: [[1, 'rgba(120,190,160,.14)']] } },
        pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, anchor: { show: false },
        title: { offsetCenter: [0, '32%'], color: '#8fb2a3', fontSize: 12 },
        detail: {
          offsetCenter: [0, '2%'], valueAnimation: true, color: '#eafff5', fontSize: 46, fontWeight: 700,
          fontFamily: 'Bahnschrift, Consolas, monospace',
          formatter: function (val) { return String(Math.round(val)); }
        },
        data: [{ value: v, name: '环境综合评分' }]
      }]
    });
  }

  GH.charts = {
    C: C,
    resizeAll: resizeAll,
    resizeView: resizeView,
    trendTempHumi: trendTempHumi,
    luxBar: luxBar,
    airRadar: airRadar,
    airScores: airScores,
    envMain: envMain,
    airGauges: airGauges,
    sensorHealth: sensorHealth,
    runtimeDonut: runtimeDonut,
    analysisMain: analysisMain,
    analysisMix: analysisMix,
    analysisHist: analysisHist,
    suitRadar: suitRadar,
    analysisAir: analysisAir,
    alarmLevelDonut: alarmLevelDonut,
    alarmTypeBar: alarmTypeBar,
    alarmTrendBar: alarmTrendBar,
    suitGauge: suitGauge
  };
})(window);
