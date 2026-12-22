import type { FromLive, ToLive } from "../audioPorts.ts";
import { beatReady } from "../chimera.ts";
import type { Piece } from "../music.ts";
import { sungSyllables } from "../plan.ts";
import type { MoppetVoice } from "../voices.ts";
import { handleBeatboxKey, type BeatHum } from "./beatbox.ts";
import { AH, HUM_TAG, liveHooks, type LiveState } from "./types.ts";
import { LiveWorkletSession } from "./workletSession.ts";

export class LiveMoppetCoordinator {
  voice: MoppetVoice | null = null;
  wordsOf: { piece: Piece; id: string } | null = null;
  latestPose: FromLive | null = null;
  private readonly session: LiveWorkletSession;
  private keys: number[] = [];
  private beatboxReadyActive = false;
  private beatHums: BeatHum[] = [];
  private auditionMidi: number | null = null;
  private auditionTimer?: ReturnType<typeof setTimeout>;
  private auditionAbortCleanup?: () => void;

  constructor(
    private readonly getState: () => LiveState,
    private readonly setState: (p: Partial<LiveState> | ((s: LiveState) => Partial<LiveState>)) => void,
  ) {
    this.session = new LiveWorkletSession(
      getState,
      () => this.voice,
      () => this.auditionMidi !== null,
      (pose) => this.onPose(pose),
    );
  }

  updateVolume(): void { this.session.updateVolume(); }
  ensureOutput(): Promise<void> { return this.session.ensureOutput(); }
  syncSyllablesToWorklet(): void { this.session.syncSyllablesToWorklet(); }
  disposeWorklet(): void { this.session.disposeWorklet(); }
  post(msg: ToLive): void { this.session.post(msg); }

  private onPose(pose: FromLive): void {
    this.latestPose = pose;
    this.setState((cur) => ({
      pose,
      ...(this.auditionMidi === null && cur.mode === "words" && cur.syllables.length > 0 && pose.cursor !== cur.next
        ? { next: pose.cursor % cur.syllables.length }
        : {}),
    }));
  }

  private disarmBeatbox(v: MoppetVoice): void {
    if (!this.beatboxReadyActive) return;
    this.beatboxReadyActive = false;
    this.post({ type: "closeMic", on: false });
    this.post({ type: "mouth", values: { ...v.artic } });
  }

  private clearAudition(restore = true): void {
    clearTimeout(this.auditionTimer);
    this.auditionTimer = undefined;
    this.auditionAbortCleanup?.();
    this.auditionAbortCleanup = undefined;
    if (this.auditionMidi === null) return;
    const midi = this.auditionMidi;
    this.auditionMidi = null;
    this.post({ type: "noteOff", midi });
    if (restore) {
      this.post({ type: "liveMode", mode: this.getState().mode === "puppet" ? "puppet" : "sing" });
      this.syncSyllablesToWorklet();
    }
  }

  private releaseAfterBoot(midi: number, releasedDuringBoot: boolean): void {
    if (!releasedDuringBoot) return;
    setTimeout(() => { if (!this.keys.includes(midi)) this.post({ type: "noteOff", midi }); }, 160);
  }

  async triggerNoteOn(midi: number, velocity = 96, channel = 0): Promise<void> {
    const st = this.getState();
    const v = this.voice;
    if (!v || st.mode === "off") return;
    this.clearAudition(true);
    const ch = Math.max(0, Math.min(15, channel));
    this.keys = this.keys.filter((k) => k !== midi).concat(midi);
    this.setState({ heldNotes: [...this.keys] });
    if (st.mode === "edit") {
      const edit = liveHooks.melodyEdit?.(midi, st.editIndex);
      const word = st.words[st.editIndex % Math.max(1, st.words.length)] ?? "la";
      this.setState({ editIndex: edit?.nextIndex ?? st.editIndex + 1, last: edit?.label ?? `MIDI ${midi}` });
      await this.audition(v, midi, word, 320);
      return;
    }
    const coldStart = !this.session.hasHandle;
    const handle = await this.session.ensureWorklet(v);
    const released = !this.keys.includes(midi);
    if (released && !coldStart) return;
    this.disarmBeatbox(v);
    if (st.mode === "puppet") {
      handle.postMessage({ type: "liveMode", mode: "puppet" });
      handle.postMessage({ type: "mouth", values: this.getState().mouth as Record<string, number> });
      handle.postMessage({ type: "noteOn", midi, velocity, channel: ch });
      this.setState({ last: `Live Perform · MIDI ${midi}` });
      return this.releaseAfterBoot(midi, released);
    }
    const curSt = this.getState();
    const syls = curSt.syllables.length ? curSt.syllables : [AH];
    const i = curSt.next % syls.length;
    this.setState({ next: (i + 1) % syls.length, last: `"${syls[i]!.text}" · MIDI ${midi}` });
    handle.postMessage({ type: "liveMode", mode: "sing" });
    handle.postMessage({ type: "noteOn", midi, velocity, channel: ch });
    this.releaseAfterBoot(midi, released);
  }

  noteOff(midi: number): boolean {
    const had = this.keys.includes(midi);
    this.keys = this.keys.filter((k) => k !== midi);
    this.setState({ heldNotes: [...this.keys] });
    if (!had) return false;
    this.post({ type: "noteOff", midi });
    if (!this.keys.length) { this.latestPose = null; this.setState({ pose: null }); }
    return true;
  }

  stopAll(): void {
    this.clearAudition(false);
    this.keys = [];
    if (this.beatHums.length) { this.beatHums = []; this.post({ type: "release", tag: HUM_TAG }); }
    this.post({ type: "stopAll" });
    this.latestPose = null;
    this.setState({ heldNotes: [], pose: null });
  }

  async audition(v: MoppetVoice, midi: number, text = "la", durationMs = 380, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return;
    this.stopAll();
    this.voice = v;
    this.updateVolume();
    const handle = await this.session.ensureWorklet(v);
    if (signal?.aborted) return;
    this.disarmBeatbox(v);
    this.auditionMidi = midi;
    handle.postMessage({ type: "liveMode", mode: "sing" });
    handle.postMessage({ type: "syllables", syllables: [sungSyllables(text)[0] ?? AH] });
    handle.postMessage({ type: "noteOn", midi, velocity: 96, channel: 0 });
    const endAudition = () => {
      if (this.auditionMidi !== midi) return;
      this.clearAudition(true);
      this.latestPose = null;
      this.setState({ pose: null });
    };
    if (signal) {
      signal.addEventListener("abort", endAudition, { once: true });
      this.auditionAbortCleanup = () => signal.removeEventListener("abort", endAudition);
    } else {
      this.auditionTimer = setTimeout(endAudition, Math.max(80, durationMs));
    }
  }

  get activePitch(): number | undefined {
    if (this.latestPose && this.latestPose.sounding >= 0) return this.latestPose.sounding;
    if (this.auditionMidi !== null) return this.auditionMidi;
    if (this.keys.length > 0) return this.keys[this.keys.length - 1];
    return this.beatHums[this.beatHums.length - 1]?.pitch;
  }

  beatKey(midi: number, velocity: number, on: boolean): string | null {
    const v = this.voice;
    const arm = async () => {
      if (!v) return null;
      const handle = await this.session.ensureWorklet(v);
      if (!this.beatboxReadyActive) {
        this.beatboxReadyActive = true;
        handle.postMessage({ type: "closeMic", on: true });
        handle.postMessage({ type: "mouth", values: { ...(beatReady(v.body) as Record<string, number>) } });
      }
      return handle;
    };
    const { sound, nextHums } = handleBeatboxKey(midi, velocity, on, Boolean(v), this.beatHums, arm, (m) => this.post(m));
    this.beatHums = nextHums;
    return sound;
  }
}
