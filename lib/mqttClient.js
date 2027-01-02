import net from 'node:net';

// Zero-dependency MQTT 3.1.1 TCP client for Home Assistant MQTT Auto-Discovery & commands.

export function encodeRemainingLength(length) {
  const bytes = [];
  let x = Math.max(0, Math.floor(Number(length) || 0));
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encodedByte |= 0x80;
    bytes.push(encodedByte);
  } while (x > 0);
  return Buffer.from(bytes);
}

export function decodeRemainingLength(buf, offset = 1) {
  let multiplier = 1;
  let value = 0;
  let pos = offset;
  let encodedByte = 0;
  do {
    if (pos >= buf.length) return null; // Need more bytes
    encodedByte = buf[pos++];
    value += (encodedByte & 0x7f) * multiplier;
    if (multiplier > 128 * 128 * 128) {
      throw new Error('Malformed MQTT remaining length.');
    }
    multiplier *= 128;
  } while ((encodedByte & 0x80) !== 0);
  return { value, nextOffset: pos };
}

function encodeUtf8String(str) {
  const data = Buffer.from(String(str ?? ''), 'utf8');
  const len = Buffer.allocUnsafe(2);
  len.writeUInt16BE(data.length, 0);
  return Buffer.concat([len, data]);
}

function wrapPacket(headerByte, body) {
  return Buffer.concat([Buffer.from([headerByte]), encodeRemainingLength(body.length), body]);
}

export function buildConnectPacket({
  clientId = 'homelab-bridge',
  username = '',
  password = '',
  keepaliveSec = 60,
  will = null,
} = {}) {
  const protoName = encodeUtf8String('MQTT');
  const protoLevel = Buffer.from([0x04]); // MQTT 3.1.1
  let connectFlags = 0x02; // Clean session

  const payloadParts = [encodeUtf8String(clientId)];
  if (will && will.topic) {
    connectFlags |= 0x04;
    if (will.retain) connectFlags |= 0x20;
    payloadParts.push(encodeUtf8String(will.topic));
    payloadParts.push(encodeUtf8String(will.payload ?? ''));
  }
  if (username) {
    connectFlags |= 0x80;
    payloadParts.push(encodeUtf8String(username));
    if (password) {
      connectFlags |= 0x40;
      payloadParts.push(encodeUtf8String(password));
    }
  }

  const keepalive = Buffer.allocUnsafe(2);
  keepalive.writeUInt16BE(Math.max(10, Math.min(65535, Math.floor(Number(keepaliveSec) || 60))), 0);

  const body = Buffer.concat([protoName, protoLevel, Buffer.from([connectFlags]), keepalive, ...payloadParts]);
  return wrapPacket(0x10, body);
}

export function buildPublishPacket(topic, payload, { retain = false } = {}) {
  const bodyStr = typeof payload === 'string' ? payload : JSON.stringify(payload ?? '');
  const topicBuf = encodeUtf8String(topic);
  const payloadBuf = Buffer.from(bodyStr, 'utf8');
  const header = 0x30 | (retain ? 0x01 : 0x00); // QoS 0
  return wrapPacket(header, Buffer.concat([topicBuf, payloadBuf]));
}

export function buildSubscribePacket(packetId, topicFilter) {
  const pid = Buffer.allocUnsafe(2);
  pid.writeUInt16BE(packetId & 0xffff, 0);
  const body = Buffer.concat([pid, encodeUtf8String(topicFilter), Buffer.from([0x00])]); // QoS 0
  return wrapPacket(0x82, body);
}

function buildPubAckPacket(packetId) {
  const pkt = Buffer.allocUnsafe(4);
  pkt[0] = 0x40;
  pkt[1] = 0x02;
  pkt.writeUInt16BE(packetId & 0xffff, 2);
  return pkt;
}

export class SimpleMqttClient {
  constructor({
    host,
    port = 1883,
    clientId = 'homelab-ha-bridge',
    username = '',
    password = '',
    keepaliveSec = 60,
    will = null,
    onMessage = null,
    onStatusChange = null,
    onConnect = null,
  }) {
    this.host = String(host || '').trim();
    this.port = Math.max(1, Math.min(65535, Number(port) || 1883));
    this.clientId = String(clientId || 'homelab-ha-bridge').slice(0, 64);
    this.username = String(username || '');
    this.password = String(password || '');
    this.keepaliveSec = Math.max(15, Math.min(300, Number(keepaliveSec) || 60));
    this.will = will;
    this.onMessage = onMessage;
    this.onStatusChange = onStatusChange;
    this.onConnect = onConnect;

    this.socket = null;
    this.connected = false;
    this.closing = false;
    this.enabled = true;
    this.rxBuf = Buffer.alloc(0);
    this.nextPacketId = 1;
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.reconnectAttempt = 0;
    this.lastError = '';
  }

  _setStatus(status, err = '') {
    this.connected = status === 'connected';
    this.lastError = err || '';
    if (typeof this.onStatusChange === 'function') {
      try {
        this.onStatusChange(status, this.lastError);
      } catch {
        // Ignore listener error
      }
    }
  }

  _clearTimers() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  connect() {
    if (this.closing || !this.enabled || !this.host) return;
    this._clearTimers();
    if (this.socket) {
      try { this.socket.destroy(); } catch { /* ignore */ }
      this.socket = null;
    }
    this.rxBuf = Buffer.alloc(0);
    this._setStatus('connecting');

    const socket = net.createConnection({ host: this.host, port: this.port });
    this.socket = socket;

    socket.on('connect', () => {
      if (this.closing || socket !== this.socket) return;
      const pkt = buildConnectPacket({
        clientId: this.clientId,
        username: this.username,
        password: this.password,
        keepaliveSec: this.keepaliveSec,
        will: this.will,
      });
      socket.write(pkt);
    });

    socket.on('data', (chunk) => {
      if (this.closing || socket !== this.socket) return;
      this.rxBuf = Buffer.concat([this.rxBuf, chunk]);
      this._drainPackets();
    });

    socket.on('error', (err) => {
      if (socket !== this.socket) return;
      this._setStatus('error', err?.message || 'MQTT socket error');
    });

    socket.on('close', () => {
      if (socket !== this.socket) return;
      this.socket = null;
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (!this.closing && this.enabled) {
        if (this.connected) this._setStatus('disconnected');
        this._scheduleReconnect();
      } else {
        this._setStatus('disconnected');
      }
    });
  }

  _scheduleReconnect() {
    if (this.closing || !this.enabled || this.reconnectTimer) return;
    const delayMs = Math.min(30000, 1500 * Math.pow(2, Math.min(5, this.reconnectAttempt)));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
    this.reconnectTimer.unref?.();
  }

  _drainPackets() {
    while (this.rxBuf.length >= 2) {
      let decoded;
      try {
        decoded = decodeRemainingLength(this.rxBuf, 1);
      } catch (err) {
        this._setStatus('error', err.message);
        try { this.socket?.destroy(); } catch { /* ignore */ }
        return;
      }
      if (!decoded) return;
      const totalLen = decoded.nextOffset + decoded.value;
      if (this.rxBuf.length < totalLen) return;

      const header = this.rxBuf[0];
      const payload = this.rxBuf.subarray(decoded.nextOffset, totalLen);
      this.rxBuf = this.rxBuf.subarray(totalLen);

      this._handlePacket(header, payload);
    }
  }

  _handlePacket(header, body) {
    const packetType = (header >> 4) & 0x0f;
    if (packetType === 2) {
      // CONNACK
      const returnCode = body.length >= 2 ? body[1] : 255;
      if (returnCode === 0) {
        this.reconnectAttempt = 0;
        this._setStatus('connected');
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (this.connected && this.socket && !this.socket.destroyed) {
            this.socket.write(Buffer.from([0xc0, 0x00])); // PINGREQ
          }
        }, Math.max(10, Math.floor(this.keepaliveSec / 2)) * 1000);
        this.pingTimer.unref?.();
        if (typeof this.onConnect === 'function') {
          try { this.onConnect(); } catch { /* ignore */ }
        }
      } else {
        this._setStatus('error', `MQTT CONNACK rejected (code ${returnCode})`);
        try { this.socket?.destroy(); } catch { /* ignore */ }
      }
      return;
    }

    if (packetType === 3) {
      // PUBLISH
      if (body.length < 2) return;
      const qos = (header >> 1) & 0x03;
      const topicLen = body.readUInt16BE(0);
      let pos = 2;
      if (pos + topicLen > body.length) return;
      const topic = body.subarray(pos, pos + topicLen).toString('utf8');
      pos += topicLen;
      if (qos > 0) {
        if (pos + 2 > body.length) return;
        const packetId = body.readUInt16BE(pos);
        pos += 2;
        if (qos === 1 && this.socket && !this.socket.destroyed) {
          this.socket.write(buildPubAckPacket(packetId));
        }
      }
      const message = body.subarray(pos).toString('utf8');
      if (typeof this.onMessage === 'function') {
        try {
          this.onMessage(topic, message);
        } catch {
          // Ignore callback error
        }
      }
    }
  }

  publish(topic, payload, { retain = false } = {}) {
    if (!this.connected || !this.socket || this.socket.destroyed) return false;
    try {
      this.socket.write(buildPublishPacket(topic, payload, { retain }));
      return true;
    } catch {
      return false;
    }
  }

  subscribe(topicFilter) {
    if (!this.connected || !this.socket || this.socket.destroyed) return false;
    const pid = this.nextPacketId++;
    if (this.nextPacketId > 65000) this.nextPacketId = 1;
    try {
      this.socket.write(buildSubscribePacket(pid, topicFilter));
      return true;
    } catch {
      return false;
    }
  }

  disconnect() {
    this.closing = true;
    this.enabled = false;
    this._clearTimers();
    if (this.socket && !this.socket.destroyed) {
      try {
        if (this.connected) this.socket.write(Buffer.from([0xe0, 0x00])); // DISCONNECT
      } catch {
        // Ignore
      }
      try { this.socket.end(); } catch { /* ignore */ }
      try { this.socket.destroy(); } catch { /* ignore */ }
    }
    this.socket = null;
    this._setStatus('disconnected');
  }
}
