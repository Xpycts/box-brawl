// Транспортный слой сети. Сейчас используется LocalTransport (офлайн),
// WebSocketTransport готов к подключению к серверу на вашем VDS.
//
// Целевая схема (roadmap): свой WebSocket-сервер (Node.js, Docker на VDS,
// автодеплой через Gitea). Сервер — источник истины (host-authoritative):
// клиенты шлют инпуты, сервер ретранслирует снапшоты состояний.

export class LocalTransport {
  constructor() { this.onmessage = null; this.onclose = null; this.connected = false; }
  async connect() { this.connected = true; }
  send(msg) { /* офлайн: некуда слать */ }
  close() { this.connected = false; }
}

export class WebSocketTransport {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.onmessage = null;
    this.onclose = null;
    this.connected = false;
  }
  connect() {
    return new Promise((resolve, reject) => {
      try { this.ws = new WebSocket(this.url); } catch (e) { reject(e); return; }
      this.ws.onopen = () => { this.connected = true; resolve(); };
      this.ws.onerror = (e) => { if (!this.connected) reject(e); };
      this.ws.onmessage = (e) => {
        try { if (this.onmessage) this.onmessage(JSON.parse(e.data)); } catch (_) {}
      };
      this.ws.onclose = () => { this.connected = false; if (this.onclose) this.onclose(); };
    });
  }
  send(obj) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  close() { if (this.ws) this.ws.close(); }
}

// cfg.serverUrl берётся из query-параметра ?server=wss://...
export function createTransport(cfg) {
  return cfg && cfg.serverUrl ? new WebSocketTransport(cfg.serverUrl) : new LocalTransport();
}
