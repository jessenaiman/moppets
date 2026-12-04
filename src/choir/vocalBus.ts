/** Clean stereo vocal bus shared by the AudioWorklet mixer and offline WAV export.
 * Routes CHIMERA's physically modelled voices with equal-power stereo spread,
 * a subsonic DC guard, vocal-driven accompaniment ducking, a consonant-preserving
 * soft-knee bus leveler, and a 0.94 safety peak ceiling. */

class HighPass {
  private x1 = 0;
  private y1 = 0;
  private readonly a: number;

  constructor(rate: number, hz = 45) {
    const dt = 1 / rate;
    const rc = 1 / (2 * Math.PI * hz);
    this.a = rc / (rc + dt);
  }

  tick(x: number): number {
    const y = this.a * (this.y1 + x - this.x1);
    this.x1 = x;
    this.y1 = y;
    return y;
  }
}

export function vocalPans(count: number) {
  const scale = count <= 1 ? 0.88 : 0.84;
  return Array.from({ length: count }, (_, i) => {
    let pan = 0;
    if (count === 2) {
      pan = i === 0 ? -0.18 : 0.18;
    } else if (count >= 3 && i > 0) {
      // Keep track 0 (the lead vocalist) dead-center (`pan = 0`) and fan supporting voices symmetrically L/R.
      const pairIdx = Math.ceil(i / 2);
      const maxPairs = Math.max(1, Math.ceil((count - 1) / 2));
      const mag = 0.12 + 0.18 * (pairIdx / maxPairs);
      pan = (i % 2 === 1 ? -1 : 1) * mag;
    }
    return { left: scale * Math.sqrt(1 - pan), right: scale * Math.sqrt(1 + pan) };
  });
}

function softKneeGain(env: number): number {
  const kneeStart = 0.64;
  const kneeWidth = 0.16;
  const slope = 0.52; // ~2.1:1 gentle bus leveling above knee; 6 ms attack lets consonants snap through
  if (env <= kneeStart) return 1;
  const over = env - kneeStart;
  const effectiveOver =
    over < kneeWidth ? (over * over) / (2 * kneeWidth) : over - kneeWidth * 0.5;
  const compressed = env - slope * effectiveOver;
  return compressed / env;
}

export class VocalBus {
  private readonly hpL: HighPass;
  private readonly hpR: HighPass;
  private readonly duckAttack: number;
  private readonly duckRelease: number;
  private readonly compAttack: number;
  private readonly compRelease: number;
  private readonly limiterRelease: number;
  private vocalEnv = 0;
  private compEnv = 0;
  private gain = 1;
  peak = 0;
  limited = 0;

  constructor(rate: number) {
    this.hpL = new HighPass(rate, 45);
    this.hpR = new HighPass(rate, 45);
    this.duckAttack = 1 - Math.exp(-1 / (rate * 0.01));
    this.duckRelease = 1 - Math.exp(-1 / (rate * 0.16));
    this.compAttack = 1 - Math.exp(-1 / (rate * 0.006));
    this.compRelease = 1 - Math.exp(-1 / (rate * 0.09));
    this.limiterRelease = 1 - Math.exp(-1 / (rate * 0.025));
  }

  process(left: Float32Array, right: Float32Array, backing: Float32Array, n: number) {
    const ceiling = 0.94;
    for (let i = 0; i < n; i++) {
      const vL = this.hpL.tick(left[i]);
      const vR = this.hpR.tick(right[i]);
      const vAmp = Math.max(Math.abs(vL), Math.abs(vR));
      this.vocalEnv +=
        (vAmp - this.vocalEnv) * (vAmp > this.vocalEnv ? this.duckAttack : this.duckRelease);
      // Duck accompaniment smoothly up to ~3 dB when singers voice phrases so consonants stay crisp.
      const duck = 1 / (1 + 0.85 * Math.min(0.55, this.vocalEnv));
      const b = backing[i] * duck;

      const rawL = vL + b;
      const rawR = vR + b;
      const rawAmp = Math.max(Math.abs(rawL), Math.abs(rawR));
      this.compEnv +=
        (rawAmp - this.compEnv) * (rawAmp > this.compEnv ? this.compAttack : this.compRelease);
      const kneeGain = softKneeGain(this.compEnv);

      const l = rawL * kneeGain;
      const r = rawR * kneeGain;
      const amplitude = Math.max(Math.abs(l), Math.abs(r));
      const target = amplitude > ceiling ? ceiling / amplitude : 1;
      this.gain =
        target < this.gain
          ? target
          : Math.min(1, this.gain + (1 - this.gain) * this.limiterRelease);
      if (this.gain < 0.999) this.limited++;
      left[i] = l * this.gain;
      right[i] = r * this.gain;
      this.peak = Math.max(this.peak, amplitude * this.gain);
    }
  }
}
