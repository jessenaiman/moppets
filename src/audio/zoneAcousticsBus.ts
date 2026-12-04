/**
 * Shared Web Audio Zone Acoustics Coloration Bus (`S-29` / `D-17` / `D-19`).
 *
 * Colors live CHIMERA vocal stems (`BrowserEnsembleAudioAdapter`, `BrowserLiveAudioAdapter`)
 * and spatialized `?play` cues according to the active map zone's `StageAcousticProfile`
 * (`warmthDb`, `airDb`, `preDelayMs`, `slapbackMs`, `rt60Sec`, `dampHz`, `wetMix`)
 * without altering offline `exportWav()` determinism.
 */
import { resolveZoneAcousticsDsp, type ZoneAcousticsDspParams } from "../play/playZoneAcoustics.ts";
import type { StageAcousticProfile, StageWorldId } from "../stage/stageWorlds.ts";
import { audio } from "./audio.ts";

interface BuiltZoneGraph {
  readonly ctx: AudioContext;
  readonly input: GainNode;
  readonly warmth: BiquadFilterNode;
  readonly air: BiquadFilterNode;
  readonly dry: GainNode;
  readonly preDelay: DelayNode;
  readonly slapDelay: DelayNode;
  readonly damp: BiquadFilterNode;
  readonly feedback: GainNode;
  readonly wet: GainNode;
  readonly output: GainNode;
}

class ZoneAcousticsBus {
  private graph: BuiltZoneGraph | null = null;
  private currentWorldId: StageWorldId = "theater";
  private currentDsp: ZoneAcousticsDspParams = resolveZoneAcousticsDsp("theater");

  constructor() {
    audio.onRebuilt(() => {
      this.graph = null;
    });
  }

  getDsp(): ZoneAcousticsDspParams {
    return this.currentDsp;
  }

  setZone(worldId: StageWorldId, overrideProfile?: StageAcousticProfile): ZoneAcousticsDspParams {
    this.currentWorldId = worldId;
    this.currentDsp = resolveZoneAcousticsDsp(worldId, overrideProfile);
    if (this.graph && this.graph.ctx === audio.ctx) {
      this.applyParams(this.graph, this.currentDsp, false);
    }
    return this.currentDsp;
  }

  private ensureGraph(): BuiltZoneGraph {
    const ctx = audio.ctx;
    if (!ctx) throw new Error("AudioContext not started");
    if (this.graph && this.graph.ctx === ctx) return this.graph;

    const input = ctx.createGain();
    const warmth = ctx.createBiquadFilter();
    warmth.type = "lowshelf";
    warmth.frequency.value = 220;

    const air = ctx.createBiquadFilter();
    air.type = "highshelf";
    air.frequency.value = 4200;

    const dry = ctx.createGain();
    const preDelay = ctx.createDelay(0.25);
    const slapDelay = ctx.createDelay(0.5);
    const damp = ctx.createBiquadFilter();
    damp.type = "lowpass";
    const feedback = ctx.createGain();
    const wet = ctx.createGain();
    const output = ctx.createGain();

    input.connect(warmth);
    warmth.connect(air);

    // Dry path
    air.connect(dry);
    dry.connect(output);

    // Zone early reflection + damped RT60 feedback loop
    air.connect(preDelay);
    preDelay.connect(slapDelay);
    slapDelay.connect(damp);
    damp.connect(wet);
    damp.connect(feedback);
    feedback.connect(slapDelay);
    wet.connect(output);

    audio.connect(output);

    const built: BuiltZoneGraph = {
      ctx,
      input,
      warmth,
      air,
      dry,
      preDelay,
      slapDelay,
      damp,
      feedback,
      wet,
      output,
    };
    this.graph = built;
    this.applyParams(built, resolveZoneAcousticsDsp(this.currentWorldId), true);
    return built;
  }

  private applyParams(g: BuiltZoneGraph, dsp: ZoneAcousticsDspParams, immediate: boolean): void {
    const now = g.ctx.currentTime;
    const tau = immediate ? 0.002 : 0.045;
    g.warmth.gain.setTargetAtTime(dsp.warmthGainDb, now, tau);
    g.air.gain.setTargetAtTime(dsp.airGainDb, now, tau);
    g.dry.gain.setTargetAtTime(dsp.dryGain, now, tau);
    g.preDelay.delayTime.setTargetAtTime(dsp.preDelaySec, now, tau);
    g.slapDelay.delayTime.setTargetAtTime(dsp.slapbackSec, now, tau);
    g.damp.frequency.setTargetAtTime(dsp.dampHz, now, tau);
    g.feedback.gain.setTargetAtTime(dsp.feedbackGain, now, tau);
    g.wet.gain.setTargetAtTime(dsp.wetGain, now, tau);
  }

  connectSource(node: AudioNode): void {
    const g = this.ensureGraph();
    node.connect(g.input);
  }
}

export const zoneAcousticsBus = new ZoneAcousticsBus();
