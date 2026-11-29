// Downsamples mono float input at the context rate to 16 kHz PCM16 LE and
// posts fixed-size frames (default 1600 samples = 100 ms) as transferable buffers.
class PcmDownsampler extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options.processorOptions || {};
    this.step = sampleRate / (o.targetRate || 16000); // input samples per output sample
    this.size = o.frameSamples || 1600;
    this.out = new Int16Array(this.size);
    this.n = 0;      // samples filled in this.out
    this.pos = 0;    // fractional read position into the current block; -1 means this.prev
    this.prev = 0;   // last input sample of the previous block
    this.on = true;
    this.port.onmessage = (e) => {
      if (e.data && typeof e.data.on === "boolean") this.on = e.data.on;
    };
  }

  process(inputs) {
    const chans = inputs[0];
    if (!chans || chans.length === 0) return true; // nothing connected yet
    const len = chans[0].length;
    let x = chans[0];
    if (chans.length > 1) { // some browsers hand over stereo even when asked for mono
      x = new Float32Array(len);
      for (const c of chans) for (let i = 0; i < len; i++) x[i] += c[i] / chans.length;
    }
    let pos = this.pos;
    while (pos < len - 1) {
      const i = Math.floor(pos);
      const f = pos - i;
      const a = i < 0 ? this.prev : x[i];
      const s = a + (x[i + 1] - a) * f;
      if (this.on) {
        const c = s < -1 ? -1 : s > 1 ? 1 : s;
        this.out[this.n++] = c < 0 ? c * 0x8000 : c * 0x7fff;
        if (this.n === this.size) {
          this.port.postMessage(this.out.buffer, [this.out.buffer]);
          this.out = new Int16Array(this.size);
          this.n = 0;
        }
      }
      pos += this.step;
    }
    this.pos = pos - len; // carry the fractional phase into the next block
    this.prev = x[len - 1];
    return true;
  }
}
registerProcessor("pcm-downsampler", PcmDownsampler);
