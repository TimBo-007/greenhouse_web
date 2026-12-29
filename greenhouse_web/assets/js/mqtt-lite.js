/* 极简 MQTT 3.1.1 over WebSocket 客户端（浏览器原生 WebSocket，无第三方依赖）
 * 支持 CONNECT / SUBSCRIBE / PUBLISH(QoS0) / PINGREQ / DISCONNECT，断线自动重连。
 * 用法：var c = new GH.MqttLite({host,port,path,username,password,keepalive});
 *       c.on('state', fn); c.on('message', fn(topic, payload)); c.connect();
 */
(function (global) {
  'use strict';
  var GH = global.GH = global.GH || {};

  var TE = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  var TD = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;

  function utf8(str) {
    if (TE) return TE.encode(String(str));
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
      else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
    }
    return new Uint8Array(out);
  }

  function decodeUtf8(buf) {
    if (TD) return TD.decode(buf);
    var s = '';
    for (var i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
    return s;
  }

  function encLen(n) {
    var out = [];
    do {
      var d = n % 128;
      n = Math.floor(n / 128);
      if (n > 0) d |= 0x80;
      out.push(d);
    } while (n > 0);
    return out;
  }

  function strField(s) {
    var b = utf8(s);
    var out = new Uint8Array(2 + b.length);
    out[0] = (b.length >> 8) & 0xff;
    out[1] = b.length & 0xff;
    out.set(b, 2);
    return out;
  }

  function concat(list) {
    var total = 0, i;
    for (i = 0; i < list.length; i++) total += list[i].length;
    var out = new Uint8Array(total), off = 0;
    for (i = 0; i < list.length; i++) { out.set(list[i], off); off += list[i].length; }
    return out;
  }

  function buildPacket(type, flags, parts) {
    var body = concat(parts);
    var head = [(type << 4) | (flags || 0)].concat(encLen(body.length));
    var out = new Uint8Array(head.length + body.length);
    out.set(head, 0);
    out.set(body, head.length);
    return out;
  }

  function randId() {
    var s = '';
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    for (var i = 0; i < 6; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
    return 'ghweb_' + s;
  }

  function MqttLite(opts) {
    opts = opts || {};
    this.opts = {
      host: opts.host || '127.0.0.1',
      port: opts.port || 8083,
      path: opts.path || '/mqtt',
      url: opts.url || '',
      username: opts.username || '',
      password: opts.password || '',
      keepalive: opts.keepalive || 60,
      clientId: opts.clientId || randId(),
      cleanSession: true
    };
    this.ws = null;
    this.state = 'offline';
    this.lastError = '';
    this.handlers = {};
    this._buf = new Uint8Array(0);
    this._closedByUser = false;
    this._reconnectTimer = null;
    this._reconnectDelay = 3000;
    this._pingTimer = null;
    this._pingWait = 0;
    this._pid = 1;
    this._connectSent = false;
    this.subscribed = [];
    this.stats = { tx: 0, rx: 0, connectAt: 0, lastRxAt: 0 };
  }

  MqttLite.prototype.on = function (evt, cb) {
    if (!this.handlers[evt]) this.handlers[evt] = [];
    this.handlers[evt].push(cb);
    return this;
  };

  MqttLite.prototype._emit = function (evt) {
    var args = Array.prototype.slice.call(arguments, 1);
    var list = this.handlers[evt];
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      try { list[i].apply(null, args); } catch (e) { /* 单个监听异常不影响其它 */ }
    }
  };

  MqttLite.prototype._setState = function (s, err) {
    this.state = s;
    if (err !== undefined) this.lastError = err || '';
    this._emit('state', s, this.lastError);
  };

  MqttLite.prototype.wsUrl = function () {
    var o = this.opts;
    if (o.url) return o.url;
    var proto = 'ws://';
    if (typeof location !== 'undefined' && location.protocol === 'https:') proto = 'wss://';
    return proto + o.host + ':' + o.port + (o.path || '/mqtt');
  };

  MqttLite.prototype.connect = function () {
    this._closedByUser = false;
    if (this.state === 'online' || this.state === 'connecting') return;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }

    var url = this.wsUrl();
    var self = this;
    this._connectSent = false;
    this._buf = new Uint8Array(0);
    this._pingWait = 0;
    this._setState('connecting');

    var ws;
    try {
      ws = new WebSocket(url, 'mqtt');
    } catch (e) {
      this._setState('offline', '无法创建连接：' + (e && e.message ? e.message : url));
      this._scheduleReconnect();
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = function () {
      if (self.ws !== ws) return;
      self._sendConnect();
    };
    ws.onmessage = function (ev) {
      if (self.ws !== ws) return;
      try {
        var data = ev.data;
        if (data instanceof ArrayBuffer) self._onData(new Uint8Array(data));
        else if (data && data.buffer) self._onData(new Uint8Array(data.buffer));
        else if (typeof data === 'string') self._onData(utf8(data));
      } catch (err) { /* 忽略单帧解析异常 */ }
    };
    ws.onerror = function () {
      if (self.ws !== ws) return;
      // 不在这里改状态，等 onclose 统一处理，避免重复重连
    };
    ws.onclose = function () {
      if (self.ws !== ws) return;
      self._drop(self._closedByUser ? '' : '连接已断开');
    };
  };

  MqttLite.prototype._sendConnect = function () {
    var o = this.opts;
    var flags = 0x02; // clean session
    var payload = [strField(o.clientId)];
    if (o.username) { flags |= 0x80; payload.push(strField(o.username)); }
    if (o.password) { flags |= 0x40; payload.push(strField(o.password)); }
    var proto = new Uint8Array([0, 4, 0x4d, 0x51, 0x54, 0x54, 4, flags, (o.keepalive >> 8) & 0xff, o.keepalive & 0xff]);
    var pkt = buildPacket(1, 0, [proto].concat(payload));
    this._connectSent = true;
    this._sendRaw(pkt);
  };

  MqttLite.prototype._sendRaw = function (u8) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try {
      this.ws.send(u8);
      this.stats.tx++;
      return true;
    } catch (e) { return false; }
  };

  MqttLite.prototype.subscribe = function (topics) {
    if (typeof topics === 'string') topics = [topics];
    var pid = this._pid++;
    if (this._pid > 65000) this._pid = 1;
    var parts = [new Uint8Array([(pid >> 8) & 0xff, pid & 0xff])];
    for (var i = 0; i < topics.length; i++) {
      parts.push(strField(topics[i]));
      parts.push(new Uint8Array([0])); // QoS 0
    }
    for (var j = 0; j < topics.length; j++) {
      if (this.subscribed.indexOf(topics[j]) < 0) this.subscribed.push(topics[j]);
    }
    return this._sendRaw(buildPacket(8, 2, parts));
  };

  MqttLite.prototype.publish = function (topic, payload) {
    if (this.state !== 'online') return false;
    var body = [strField(topic), utf8(payload === undefined || payload === null ? '' : payload)];
    return this._sendRaw(buildPacket(3, 0, body));
  };

  MqttLite.prototype.disconnect = function () {
    this._closedByUser = true;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    this._stopPing();
    var ws = this.ws;
    this.ws = null;
    if (ws) {
      try { if (ws.readyState === 1) ws.send(new Uint8Array([0xe0, 0x00])); } catch (e) { /* ignore */ }
      try { ws.close(); } catch (e) { /* ignore */ }
    }
    this._setState('offline', '');
  };

  MqttLite.prototype._onData = function (chunk) {
    this.stats.rx++;
    this.stats.lastRxAt = Date.now();
    this._buf = concat([this._buf, chunk]);
    var buf = this._buf;
    var offset = 0;
    while (buf.length - offset >= 2) {
      var first = buf[offset];
      var mul = 1, len = 0, pos = offset + 1, byte = 0, complete = true;
      do {
        if (pos >= buf.length) { complete = false; break; }
        byte = buf[pos++];
        len += (byte & 127) * mul;
        mul *= 128;
        if (mul > 128 * 128 * 128) { complete = false; break; }
      } while (byte & 128);
      if (!complete) break;
      if (buf.length - pos < len) break;
      var body = buf.subarray(pos, pos + len);
      offset = pos + len;
      this._handle(first, body);
    }
    if (offset > 0) this._buf = buf.subarray(offset);
  };

  MqttLite.prototype._handle = function (first, body) {
    var type = (first >> 4) & 0x0f;
    if (type === 2) { // CONNACK
      var rc = body.length > 1 ? body[1] : 1;
      if (rc === 0) {
        this._reconnectDelay = 3000;
        this.stats.connectAt = Date.now();
        this._setState('online', '');
        this._startPing();
        if (this.subscribed.length) {
          // 重连后重新订阅
          var topics = this.subscribed.slice();
          this.subscribed = [];
          this.subscribe(topics);
        }
        this._emit('connect');
      } else {
        var reasons = { 1: '不支持的协议版本', 2: '客户端标识被拒绝', 3: '服务不可用', 4: '用户名或密码错误', 5: '未授权' };
        this._forceClose('CONNACK 拒绝：' + (reasons[rc] || ('rc=' + rc)));
      }
    } else if (type === 3) { // PUBLISH
      if (body.length < 2) return;
      var tlen = (body[0] << 8) | body[1];
      if (body.length < 2 + tlen) return;
      var topic = decodeUtf8(body.subarray(2, 2 + tlen));
      var qos = (first >> 1) & 0x03;
      var p = 2 + tlen;
      if (qos > 0) p += 2; // packet id
      if (p > body.length) p = body.length;
      var payload = decodeUtf8(body.subarray(p));
      this._emit('message', topic, payload);
    } else if (type === 13) { // PINGRESP
      this._pingWait = 0;
    } else if (type === 9) { // SUBACK
      this._emit('suback');
    }
  };

  MqttLite.prototype._startPing = function () {
    var self = this;
    this._stopPing();
    this._pingTimer = setInterval(function () {
      if (self.state !== 'online') return;
      if (self._pingWait >= 2) {
        self._forceClose('心跳超时');
        return;
      }
      self._pingWait++;
      self._sendRaw(new Uint8Array([0xc0, 0x00]));
    }, 20000);
  };

  MqttLite.prototype._stopPing = function () {
    if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
    this._pingWait = 0;
  };

  MqttLite.prototype._forceClose = function (reason) {
    var ws = this.ws;
    this.ws = null;
    if (ws) { try { ws.close(); } catch (e) { /* ignore */ } }
    this._drop(reason);
  };

  MqttLite.prototype._drop = function (reason) {
    this._stopPing();
    this.ws = null;
    var wasOnline = this.state === 'online';
    if (this._closedByUser) {
      this._setState('offline', '');
      return;
    }
    var err = reason || '';
    if (!err && typeof location !== 'undefined' && location.protocol === 'https:' && this.wsUrl().indexOf('wss://') !== 0) {
      err = 'HTTPS 页面禁止连接 ws://，请配置 wss 地址或本地打开';
    }
    this._setState('offline', err);
    if (wasOnline) this._emit('disconnect', err);
    this._scheduleReconnect();
  };

  MqttLite.prototype._scheduleReconnect = function () {
    var self = this;
    if (this._closedByUser || this._reconnectTimer) return;
    var delay = this._reconnectDelay;
    this._reconnectDelay = Math.min(Math.round(this._reconnectDelay * 1.5), 15000);
    this._reconnectTimer = setTimeout(function () {
      self._reconnectTimer = null;
      if (!self._closedByUser) self.connect();
    }, delay);
  };

  GH.MqttLite = MqttLite;
})(window);
