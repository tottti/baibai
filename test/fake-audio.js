// 音の仕組みのまね。何がいつ鳴らされたかだけを記録する。
export function fakeAudio() {
  const log = { made: [], started: [], live: 0, most: 0, stops: 0 };
  const param = () => ({ value: 0, setTargetAtTime() {} });
  class Ctx { constructor() { this.state = 'suspended'; this.currentTime = 0; this.baseLatency = 0.01; log.made.push(this); }
    async resume() { if (log.locked) return new Promise(() => {}); this.state = 'running'; } async suspend() { this.state = 'suspended'; } async close() { this.state = 'closed'; }
    createBuffer(c, n) { const d = new Float32Array(n); return { length: n, getChannelData: () => d }; }
    createDynamicsCompressor() { return { threshold: param(), ratio: param(), knee: param(), attack: param(), release: param(), connect() {} }; }
    createGain() { return { gain: param(), connect() {}, disconnect() {} }; }
    createBufferSource() { const s = { connect() {}, start(when) { s.when = when; log.started.push(s); }, stop() { log.stops++; } }; return s; } }
  return { Ctx, log };
}
