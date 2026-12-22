import type { FromLive, LiveWorkletHandle, ToLive } from "../audioPorts.ts";
import { singingSource } from "../character.ts";
import { voiceLevel } from "../voiceLevels.ts";
import { MIX_LEVEL, type MoppetVoice } from "../voices.ts";
import { AH, liveHooks, type LiveState } from "./types.ts";

function voiceCacheKey(v: MoppetVoice): string {
  return `${v.id}:${v.body.female.toFixed(3)}:${v.body.child.toFixed(3)}:${(v.size ?? 1).toFixed(3)}:${v.vibrato}:${v.artic.larynx.toFixed(3)}:${v.artic.epilarynx.toFixed(3)}:${v.artic.ventricular.toFixed(3)}:${v.artic.root.toFixed(3)}`;
}

function sendVoice(handle: LiveWorkletHandle, v: MoppetVoice): void {
  handle.postMessage({ type: "voice", body: v.body, size: v.size ?? 1, vibrato: v.vibrato, artic: { ...v.artic }, source: { ...singingSource(v.source) } });
}

export class LiveWorkletSession {
  private handle: LiveWorkletHandle | null = null;
  private openingPromise: Promise<LiveWorkletHandle> | null = null;
  private activeVoiceKey = "";

  constructor(
    private readonly getState: () => LiveState,
    private readonly getVoice: () => MoppetVoice | null,
    private readonly isAuditioning: () => boolean,
    private readonly onPose: (pose: FromLive) => void,
  ) {}

  get hasHandle(): boolean {
    return this.handle !== null;
  }

  updateVolume(): void {
    const v = this.getVoice();
    if (v && liveHooks.audioPort) {
      liveHooks.audioPort.setGain((MIX_LEVEL[v.id] ?? 1) * voiceLevel(v.id));
    }
  }

  async ensureOutput(): Promise<void> {
    if (!liveHooks.audioPort) return;
    await liveHooks.audioPort.ensureOutput();
    this.updateVolume();
  }

  syncSyllablesToWorklet(): void {
    if (!this.handle || this.isAuditioning()) return;
    const st = this.getState();
    this.handle.postMessage({ type: "syllables", syllables: st.syllables.length ? st.syllables : [AH] });
    this.handle.postMessage({ type: "cursor", index: st.next });
  }

  private openNewWorklet(v: MoppetVoice, key: string): Promise<LiveWorkletHandle> {
    const st = this.getState();
    const initialMouth = st.mode === "puppet" ? (st.mouth as Record<string, number>) : null;
    this.openingPromise = liveHooks.audioPort!
      .openWorklet(v, { ...singingSource(v.source) }, initialMouth, this.onPose)
      .then((handle) => {
        const curSt = this.getState();
        this.handle = handle;
        this.activeVoiceKey = key;
        handle.postMessage({ type: "mpe", on: curSt.mpe });
        handle.postMessage({ type: "liveMode", mode: curSt.mode === "puppet" ? "puppet" : "sing" });
        this.syncSyllablesToWorklet();
        return handle;
      })
      .finally(() => { this.openingPromise = null; });
    return this.openingPromise;
  }

  async ensureWorklet(v: MoppetVoice): Promise<LiveWorkletHandle> {
    if (!liveHooks.audioPort) throw new Error("Live audio port not configured");
    await this.ensureOutput();
    const key = voiceCacheKey(v);
    if (!this.handle) {
      const handle = await (this.openingPromise ?? this.openNewWorklet(v, key));
      if (this.activeVoiceKey !== key) { this.activeVoiceKey = key; sendVoice(handle, v); }
      return handle;
    }
    if (this.activeVoiceKey !== key) {
      this.activeVoiceKey = key;
      sendVoice(this.handle, v);
      const st = this.getState();
      if (st.mode === "puppet") this.handle.postMessage({ type: "mouth", values: st.mouth as Record<string, number> });
      this.syncSyllablesToWorklet();
    }
    return this.handle;
  }

  disposeWorklet(): void {
    if (!this.handle) return;
    this.handle.dispose();
    this.handle = null;
    this.activeVoiceKey = "";
  }

  post(msg: ToLive): void {
    this.handle?.postMessage(msg);
  }
}
