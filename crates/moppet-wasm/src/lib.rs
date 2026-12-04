//! The Moppets' engine build over upstream CHIMERA (`crates/chimera` and `crates/chimera-wasm`):
//! this module links CHIMERA's whole C ABI unchanged (`chimera_wasm`: the JSON calls, planning,
//! the beatbox, creatures) and adds what is Moppet-only:
//!
//! - **An airway of any size.** A Moppet is a body (male, female, child) at a size: Gruff and
//!   Clank are giants (×1.5), Pip and Chip small. Every length and area of the airway and the glottis
//!   follows one scale, so every resonance moves together ([`sized_anatomy`]).
//! - **`moppet_*`**: a voice handle like CHIMERA's `engine_*` one (same records, value area and
//!   telemetry block), whose body call takes the size, plus CHIMERA's zero-allocation live
//!   [`Singer`] and MPE expression router for real-time keyboard/MIDI play.
//!
//! The contract is CHIMERA's (`chimera/docs/rust-engine.md`): no allocation while rendering, output
//! independent of block size. A body, size, or syllable-list change allocates off the render loop.

mod close_mic;

use chimera::anatomy::human::{ArticKey, ArticPatch, BodyMix, HumanBody, N_ARTIC};
use chimera::control::score::{Gesture, Label, Targets};
use chimera::control::singer::{Singer, syllables_from};
use chimera::engine::{Engine, MAX_SCHEDULE};
use chimera::math::{clamp, pow};
use chimera::phonetics::Syllable;
use chimera::phonetics::beatbox::MAX_BEAT_STEPS;
use chimera::voice::human_voice::{HumanVoice, SourcePatch, TELE_LABELS, VoiceTelemetry, oversample_for};
pub use chimera_wasm::{GESTURE_RECORD, MAX_RENDER, STEP_RECORD, TELE_HEADER, read_gesture, read_step};
use close_mic::CloseMic;

/// Smallest and largest airway a Moppet may have, as its overall scale against the adult male
/// (body scale × size): the human bodies span 0.74 (child) to 1; a cartoon cast needs more. Below
/// about 0.65 the running voice stops phonating cleanly (the static airway still resonates right,
/// the folds don't), so the scale is clamped here, whatever the body.
pub const SCALE_RANGE: (f64, f64) = (0.65, 1.6);

const LIVE_CHAR_TAG_BASE: f64 = 700_001.0;
const BEND_RANGE: f64 = 2.0;
const MPE_BEND_RANGE: f64 = 48.0;
const PRESSURE_DEPTH: f64 = 0.75;
const BREATH_MAX: f64 = 22.0;
const SLIDE_LANDING_SECONDS: f64 = 0.05;

#[inline]
fn midi_to_hz(midi: f64) -> f64 {
    440.0 * pow(2.0, (midi - 69.0) / 12.0)
}

/// A body's anatomy at a Moppet's size; at 1 exactly CHIMERA's calibrated body.
pub fn sized_anatomy(body: BodyMix, size: f64) -> HumanBody {
    let anatomy = body.body();
    if size == 1.0 || !size.is_finite() || size <= 0.0 {
        return anatomy;
    }
    HumanBody { scale: clamp(anatomy.scale * size, SCALE_RANGE.0, SCALE_RANGE.1), ..anatomy }
}

/// Switch `e` to `body` at `size`, as CHIMERA's `set_body` does (it carries the source, posture and
/// breath over; pitch resets to the body's default): a giant sings the notes it is given.
pub fn set_body_sized(e: &mut Engine, body: BodyMix, size: f64, gate: f64) {
    e.set_body(body);
    let size = if size.is_finite() && size > 0.0 { size } else { 1.0 };
    if size == 1.0 {
        return;
    }
    let fs = e.sample_rate;
    let prev = core::mem::replace(e.voice_mut(), HumanVoice::new(fs, sized_anatomy(body, size), oversample_for(fs)));
    let v = e.voice_mut();
    v.set_source(&SourcePatch::from_source(&prev.source));
    let mut target = ArticPatch::default();
    for (k, x) in prev.artic.target.to_array().iter().enumerate() {
        target.values[k] = Some(*x);
    }
    v.set_articulation(&target, Some(prev.artic.tip_free));
    e.set_gate(gate);
}

// ------------------------------------------------------------------ the Moppet voice handle

/// A sized voice and the buffers JavaScript reads and writes (laid out as CHIMERA's `Handle`).
pub struct MoppetHandle {
    engine: Engine,
    singer: Singer,
    live_mode: u32,
    mpe: bool,
    play_keys: Vec<u8>,
    bend: [f32; 16],
    last_bend: f32,
    pressure: [f32; 16],
    slide: [f32; 16],
    slide_origin: [f32; 16],
    slide_landing: [u32; 16],
    note_channel: [u8; 128],
    key_pressure: [f32; 128],
    expr_note: Option<u8>,
    expr_channel: u8,
    base_pressure: f64,
    base_brightness: f64,
    live_vibrato: f64,
    char_larynx: f64,
    char_epilarynx: f64,
    char_ventricular: f64,
    char_root: f64,
    char_tag: f64,
    char_active: bool,
    close_mic: CloseMic,
    close_mic_on: bool,
    gate: f64,
    out: Vec<f32>,
    records: Vec<u8>,
    gestures: Vec<Gesture>,
    values: Vec<f64>,
    tele: VoiceTelemetry,
    tele_block: Vec<f64>,
    tele_labels: Vec<u8>,
}

impl MoppetHandle {
    fn sounding(&self) -> Option<u8> {
        if self.live_mode == 1 {
            self.play_keys.last().copied()
        } else {
            self.singer.sounding_note()
        }
    }

    fn update_bend(&mut self) {
        let wheel = if self.mpe { self.bend[0] } else { self.last_bend };
        let ch = self.expr_channel as usize;
        let note_ratio = if self.mpe && ch != 0 {
            pow(2.0, (self.bend[ch] as f64 - 0.5) * 2.0 * MPE_BEND_RANGE / 12.0)
        } else {
            1.0
        };
        let wheel_ratio = pow(2.0, (wheel as f64 - 0.5) * 2.0 * BEND_RANGE / 12.0);
        self.engine.set_bend(wheel_ratio * note_ratio);
    }

    fn apply_expression(&mut self) {
        let ch = self.expr_channel as usize;
        let ch_press = self.pressure[0].max(self.pressure[ch]);
        let key_press = self.expr_note.map_or(0.0, |n| self.key_pressure[n as usize]);
        let press = ch_press.max(key_press) as f64;
        let pressure = (self.base_pressure * (1.0 + PRESSURE_DEPTH * press)).min(BREATH_MAX);
        let slide_delta = if self.mpe && ch != 0 {
            (self.slide[ch] - self.slide_origin[ch]) as f64
        } else {
            0.0
        };
        let brightness = clamp(self.base_brightness + slide_delta, 0.0, 1.0);
        self.engine.set_source(&SourcePatch {
            pressure: Some(pressure),
            brightness: Some(brightness),
            ..Default::default()
        });
    }

    fn note_started(&mut self, midi: u8, channel: u8) {
        let ch = (channel & 15) as usize;
        self.note_channel[midi as usize] = ch as u8;
        self.slide_origin[ch] = self.slide[ch];
        self.slide_landing[ch] = (SLIDE_LANDING_SECONDS * self.engine.sample_rate).round() as u32;
        self.key_pressure[midi as usize] = 0.0;
    }

    fn follow_expression(&mut self) {
        if let Some(note) = self.sounding() {
            self.expr_note = Some(note);
            self.expr_channel = self.note_channel[note as usize];
            self.update_bend();
            self.apply_expression();
        }
    }

    fn clear_expression(&mut self) {
        self.bend = [0.5; 16];
        self.last_bend = 0.5;
        self.pressure = [0.0; 16];
        self.slide = [0.5; 16];
        self.slide_origin = [0.5; 16];
        self.slide_landing = [0; 16];
        self.key_pressure = [0.0; 128];
        self.expr_note = None;
        self.update_bend();
        self.apply_expression();
    }

    fn refresh_character_posture(&mut self) {
        if self.char_active {
            self.engine.release(self.char_tag);
            self.engine.release(self.char_tag + 1.0);
            self.char_active = false;
        }
        if self.live_mode != 0 || self.close_mic_on {
            return;
        }
        self.char_tag += 2.0;
        let tag = self.char_tag;
        let posture = Gesture {
            t0: 0.0,
            t1: 86_400.0,
            ramp_in: 0.02,
            ramp_out: 0.05,
            strength: 1.2,
            targets: Targets::default()
                .with(ArticKey::Larynx, self.char_larynx)
                .with(ArticKey::Epilarynx, self.char_epilarynx)
                .with(ArticKey::Ventricular, self.char_ventricular),
            speed: None,
            release_hold: None,
            label: Some(Label::new("character")),
            tag: Some(tag),
        };
        if self.char_root.abs() > 1e-4 {
            let root_bias = Gesture {
                t0: 0.0,
                t1: 86_400.0,
                ramp_in: 0.02,
                ramp_out: 0.05,
                strength: 6.0,
                targets: Targets::default().with(ArticKey::Root, self.char_root),
                speed: None,
                release_hold: None,
                label: Some(Label::new("character")),
                tag: Some(tag + 1.0),
            };
            self.engine.schedule(&[posture, root_bias], 0.0, false);
        } else {
            self.engine.schedule(&[posture], 0.0, false);
        }
        self.char_active = true;
    }
}

fn opt(x: f64) -> Option<f64> {
    if x.is_nan() { None } else { Some(x) }
}

macro_rules! handle {
    ($h:expr) => {
        unsafe { &mut *$h }
    };
}

/// Lead time CHIMERA inserts between starting its beat sequencer and beat zero.
#[unsafe(no_mangle)]
pub extern "C" fn moppet_beat_preroll_seconds() -> f64 {
    chimera::control::beat_player::BeatPlayer::HORIZON
}

/// Schedule the step in the first beat-record slot on the absolute performance clock.
///
/// # Safety
/// `h` must be a live Moppet handle with a step written into its record buffer.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_beat_hit_at(h: *mut MoppetHandle, seconds: f64, length: f64) {
    let h = handle!(h);
    if let Some(step) = chimera_wasm::read_step(&h.records[..chimera_wasm::STEP_RECORD]) {
        h.engine.beat_hit_at(&step, seconds, length, None);
    }
}

/// Play the step in the first beat-record slot as soon as the airway can form it (`clock + beat_lead`),
/// with optional open-ended `tag` (NaN: none) for Beatbox hum release.
///
/// # Safety
/// `h` must be a live Moppet handle with a step written into its record buffer.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_beat_hit(h: *mut MoppetHandle, length: f64, tag: f64) {
    let h = handle!(h);
    if let Some(step) = chimera_wasm::read_step(&h.records[..chimera_wasm::STEP_RECORD]) {
        let hit = h.engine.clock() + h.engine.beat_lead(step.id.as_str());
        h.engine.beat_hit_at(&step, hit, length, opt(tag));
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn moppet_new(sample_rate: f64) -> *mut MoppetHandle {
    let mut h = Box::new(MoppetHandle {
        engine: Engine::new(sample_rate),
        singer: Singer::new(),
        live_mode: 0,
        mpe: true,
        play_keys: Vec::with_capacity(128),
        bend: [0.5; 16],
        last_bend: 0.5,
        pressure: [0.0; 16],
        slide: [0.5; 16],
        slide_origin: [0.5; 16],
        slide_landing: [0; 16],
        note_channel: [0; 128],
        key_pressure: [0.0; 128],
        expr_note: None,
        expr_channel: 0,
        base_pressure: 7.2,
        base_brightness: 0.25,
        live_vibrato: 18.0,
        char_larynx: 0.0,
        char_epilarynx: 0.0,
        char_ventricular: 0.0,
        char_root: 0.0,
        char_tag: LIVE_CHAR_TAG_BASE,
        char_active: false,
        close_mic: CloseMic::new(sample_rate),
        close_mic_on: false,
        gate: 0.0,
        out: vec![0.0; MAX_RENDER],
        records: vec![0u8; MAX_SCHEDULE * GESTURE_RECORD],
        gestures: Vec::with_capacity(MAX_SCHEDULE),
        values: vec![f64::NAN; 32],
        tele: VoiceTelemetry::default(),
        tele_block: Vec::with_capacity(TELE_HEADER + 1024),
        tele_labels: vec![0u8; TELE_LABELS],
    });
    h.engine.telemetry(&mut h.tele);
    Box::into_raw(h)
}

/// Enable or disable CHIMERA's deterministic Rust `CloseMic` chain (`chimera::math`) on rendered output.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_set_close_mic(h: *mut MoppetHandle, on: u32) {
    let h = handle!(h);
    let next = on != 0;
    if h.close_mic_on != next {
        h.close_mic_on = next;
        h.refresh_character_posture();
    }
}

/// Configure and start/stop the engine's step sequencer on this Moppet handle.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_set_beat(h: *mut MoppetHandle, has_steps: u32, count: usize, bpm: f64, swing: f64, playing: u32) {
    let h = handle!(h);
    if has_steps != 0 {
        let count = count.min(MAX_BEAT_STEPS);
        let mut steps = [None; MAX_BEAT_STEPS];
        for (i, s) in steps.iter_mut().enumerate().take(count) {
            *s = read_step(&h.records[i * STEP_RECORD..(i + 1) * STEP_RECORD]);
        }
        h.engine.set_beat_steps(&steps[..count]);
    }
    if !bpm.is_nan() || !swing.is_nan() {
        h.engine.set_beat_tempo(opt(bpm), opt(swing));
    }
    match playing {
        0 => h.engine.set_beat_playing(false),
        1 => h.engine.set_beat_playing(true),
        _ => {}
    }
}

/// # Safety
/// `h` must come from `moppet_new` and not be used afterwards.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_free(h: *mut MoppetHandle) {
    if !h.is_null() {
        drop(unsafe { Box::from_raw(h) });
    }
}

/// Render `n` (≤ MAX_RENDER) frames; returns the output buffer's address.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_render(h: *mut MoppetHandle, n: usize) -> *const f32 {
    let h = handle!(h);
    let n = n.min(MAX_RENDER);
    let step = n as u32;
    for rem in &mut h.slide_landing {
        *rem = rem.saturating_sub(step);
    }
    h.engine.render(&mut h.out[..n]);
    if h.close_mic_on {
        h.close_mic.process(&mut h.out[..n]);
    }
    h.out.as_ptr()
}

/// The record area JavaScript fills before `moppet_schedule` (MAX_SCHEDULE gesture records).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_records(h: *mut MoppetHandle) -> *mut u8 {
    handle!(h).records.as_mut_ptr()
}

/// Schedule `count` records, times relative to now + `lead`; returns the plan's time 0 on the clock.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_schedule(h: *mut MoppetHandle, count: usize, lead: f64, replace: u32) -> f64 {
    let h = handle!(h);
    let count = count.min(MAX_SCHEDULE);
    h.gestures.clear();
    for i in 0..count {
        h.gestures.push(read_gesture(&h.records[i * GESTURE_RECORD..(i + 1) * GESTURE_RECORD]));
    }
    h.engine.schedule(&h.gestures, lead, replace != 0)
}

/// A scratch array of 32 f64 for value-carrying calls (artic and source patches).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_values(h: *mut MoppetHandle) -> *mut f64 {
    handle!(h).values.as_mut_ptr()
}

/// The articulation in the value area (N_ARTIC values in ArticKey order, NaN: unchanged).
/// `tip_free`: 0 false, 1 true, anything else unchanged.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_set_artic(h: *mut MoppetHandle, tip_free: u32) {
    let h = handle!(h);
    let mut p = ArticPatch::default();
    for k in 0..N_ARTIC {
        p.values[k] = opt(h.values[k]);
    }
    h.engine.set_artic(&p, if tip_free < 2 { Some(tip_free == 1) } else { None });
}

/// Source values in the value area, in CHIMERA's order (NaN: unchanged): f0, glide, pressure,
/// breathiness, tension, fry, roughness, vibratoDepth, vibratoRate, drift, voiced (0/1), brightness.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_set_source(h: *mut MoppetHandle) {
    let h = handle!(h);
    let v = &h.values;
    if let Some(pr) = opt(v[2]) {
        h.base_pressure = pr;
    }
    if let Some(br) = opt(v[11]) {
        h.base_brightness = br;
    }
    let p = SourcePatch {
        f0: opt(v[0]),
        glide: opt(v[1]),
        pressure: opt(v[2]),
        breathiness: opt(v[3]),
        tension: opt(v[4]),
        fry: opt(v[5]),
        roughness: opt(v[6]),
        vibrato_depth: opt(v[7]),
        vibrato_rate: opt(v[8]),
        drift: opt(v[9]),
        voiced: opt(v[10]).map(|x| x != 0.0),
        brightness: opt(v[11]),
    };
    h.engine.set_source(&p);
}

/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_set_gate(h: *mut MoppetHandle, level: f64) {
    let h = handle!(h);
    h.gate = level;
    h.engine.set_gate(level);
}

/// The Moppet's body (`female`, `child` 0…1, as CHIMERA's `BodyMix`) at `size` (1: the body as
/// calibrated; the overall scale is clamped to [`SCALE_RANGE`]). Allocates.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_set_body(h: *mut MoppetHandle, female: f64, child: f64, size: f64) {
    let h = handle!(h);
    let body = BodyMix::new(female, child);
    h.char_active = false;
    set_body_sized(&mut h.engine, body, size, h.gate);
    h.singer.body = body;
    h.engine.telemetry(&mut h.tele); // a resized airway has a different number of sections
}

/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_stop_speech(h: *mut MoppetHandle) {
    handle!(h).engine.stop_speech();
}

/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_release(h: *mut MoppetHandle, tag: f64) {
    handle!(h).engine.release(tag);
}

/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_clock(h: *mut MoppetHandle) -> f64 {
    handle!(h).engine.clock()
}

/// A telemetry snapshot in CHIMERA's flat block layout (see `chimera_wasm::engine_telemetry`).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_telemetry(h: *mut MoppetHandle) -> *const f64 {
    let h = handle!(h);
    h.engine.telemetry(&mut h.tele);
    h.tele.write_flat(&mut h.tele_block, &mut h.tele_labels);
    h.tele_block.as_ptr()
}

/// The active-label area of the last telemetry snapshot: up to 4 × (length byte, 24 bytes).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_tele_labels(h: *mut MoppetHandle) -> *const u8 {
    handle!(h).tele_labels.as_ptr()
}

// ------------------------------------------------------------------ live Singer & MPE control

/// Configure the Moppet's live character posture (`larynx`, `epilarynx`, `ventricular`, `root`),
/// vibrato depth (cents), and base pressure/brightness for CHIMERA's Rust `Singer`.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_configure_voice(
    h: *mut MoppetHandle,
    vibrato: f64,
    base_pressure: f64,
    base_brightness: f64,
    larynx: f64,
    epilarynx: f64,
    ventricular: f64,
    root: f64,
) {
    let h = handle!(h);
    h.live_vibrato = vibrato.max(0.0);
    h.singer.vibrato = h.live_vibrato;
    if base_pressure.is_finite() && base_pressure > 0.0 {
        h.base_pressure = base_pressure;
    }
    if base_brightness.is_finite() {
        h.base_brightness = clamp(base_brightness, 0.0, 1.0);
    }
    h.char_larynx = if larynx.is_finite() { larynx } else { 0.0 };
    h.char_epilarynx = if epilarynx.is_finite() { epilarynx } else { 0.0 };
    h.char_ventricular = if ventricular.is_finite() { ventricular } else { 0.0 };
    h.char_root = if root.is_finite() { root } else { 0.0 };
    let depth = if h.live_mode == 1 { h.live_vibrato } else { 0.0 };
    h.engine.set_source(&SourcePatch { vibrato_depth: Some(depth), ..Default::default() });
    h.refresh_character_posture();
    h.apply_expression();
}

/// Load a JSON array of CHIMERA `Syllable`s into the live `Singer` (`0` = ok, `1` = bad JSON).
///
/// # Safety
/// `h` must be a live handle; `ptr..ptr+len` must be valid UTF-8 JSON.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_set_syllables(h: *mut MoppetHandle, ptr: *const u8, len: usize) -> u32 {
    let h = handle!(h);
    let bytes = unsafe { core::slice::from_raw_parts(ptr, len) };
    let Ok(parsed) = serde_json::from_slice::<Vec<Syllable>>(bytes) else {
        return 1;
    };
    let live = syllables_from(&parsed);
    drop(h.singer.set_syllables(live));
    0
}

/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_set_cursor(h: *mut MoppetHandle, index: usize) {
    handle!(h).singer.set_cursor(index);
}

/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_cursor(h: *mut MoppetHandle) -> u32 {
    handle!(h).singer.cursor() as u32
}

/// Returns the currently sounding MIDI note (`0..127`), or `-1` when silent.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_sounding_note(h: *mut MoppetHandle) -> i32 {
    handle!(h).sounding().map_or(-1, |m| m as i32)
}

/// Set live keyboard mode: `0` = Sing (`chimera::Singer`), `1` = Puppet (`Play` direct gate/f0).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_set_mode(h: *mut MoppetHandle, mode: u32) {
    let h = handle!(h);
    if h.live_mode == mode {
        return;
    }
    h.singer.stop_all(&mut h.engine);
    h.play_keys.clear();
    h.gate = 0.0;
    h.engine.set_gate(0.0);
    h.live_mode = mode;
    let depth = if mode == 1 { h.live_vibrato } else { 0.0 };
    h.engine.set_source(&SourcePatch { vibrato_depth: Some(depth), ..Default::default() });
    h.refresh_character_posture();
}

/// Enable (`1`) or disable (`0`) MPE Lower Zone channel routing.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_set_mpe(h: *mut MoppetHandle, on: u32) {
    let h = handle!(h);
    h.mpe = on != 0;
    h.update_bend();
    h.apply_expression();
}

/// Trigger a live note-on (`midi` 0..127, `velocity` 0..127, `channel` 0..15).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_note_on(h: *mut MoppetHandle, midi: u32, velocity: f64, channel: u32) {
    let h = handle!(h);
    let m = midi.min(127) as u8;
    let ch = (channel & 15) as u8;
    h.note_started(m, ch);
    if h.live_mode == 1 {
        h.play_keys.retain(|&k| k != m);
        h.play_keys.push(m);
        h.engine.set_source(&SourcePatch::f0(midi_to_hz(m as f64)));
        h.gate = 1.0;
        h.engine.set_gate(1.0);
    } else {
        if !h.char_active && !h.close_mic_on {
            h.refresh_character_posture();
        }
        h.singer.note_on(&mut h.engine, m, velocity);
    }
    h.follow_expression();
}

/// Trigger a live note-off (`midi` 0..127).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_note_off(h: *mut MoppetHandle, midi: u32) {
    let h = handle!(h);
    let m = midi.min(127) as u8;
    if h.live_mode == 1 {
        h.play_keys.retain(|&k| k != m);
        if let Some(&last) = h.play_keys.last() {
            h.engine.set_source(&SourcePatch::f0(midi_to_hz(last as f64)));
        } else {
            h.gate = 0.0;
            h.engine.set_gate(0.0);
        }
    } else {
        h.singer.note_off(&mut h.engine, m);
    }
    h.follow_expression();
}

/// Release all live notes and reset MPE expression to rest.
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_stop_all(h: *mut MoppetHandle) {
    let h = handle!(h);
    h.singer.stop_all(&mut h.engine);
    h.play_keys.clear();
    h.gate = 0.0;
    h.engine.set_gate(0.0);
    h.clear_expression();
}

/// Pitch bend in `[-1.0, 1.0]` (`0.0` centered) on `channel` (`0..15`).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_bend(h: *mut MoppetHandle, channel: u32, norm: f64) {
    let h = handle!(h);
    let ch = (channel & 15) as usize;
    let u = (clamp(norm, -1.0, 1.0) * 0.5 + 0.5) as f32;
    h.bend[ch] = u;
    h.last_bend = u;
    h.update_bend();
}

/// Channel pressure in `[0.0, 1.0]` on `channel` (`0..15`).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_pressure(h: *mut MoppetHandle, channel: u32, norm01: f64) {
    let h = handle!(h);
    let ch = (channel & 15) as usize;
    h.pressure[ch] = clamp(norm01, 0.0, 1.0) as f32;
    h.apply_expression();
}

/// Polyphonic key pressure in `[0.0, 1.0]` on `midi` (`0..127`).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_key_pressure(h: *mut MoppetHandle, midi: u32, norm01: f64) {
    let h = handle!(h);
    let m = midi.min(127) as usize;
    h.key_pressure[m] = clamp(norm01, 0.0, 1.0) as f32;
    if h.expr_note == Some(m as u8) {
        h.apply_expression();
    }
}

/// MPE `CC 74` brightness slide in `[0.0, 1.0]` on `channel` (`0..15`).
///
/// # Safety
/// `h` must be a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn moppet_live_slide(h: *mut MoppetHandle, channel: u32, norm01: f64) {
    let h = handle!(h);
    let ch = (channel & 15) as usize;
    let val = clamp(norm01, 0.0, 1.0) as f32;
    h.slide[ch] = val;
    if h.slide_landing[ch] > 0 {
        h.slide_origin[ch] = val;
    }
    h.apply_expression();
}
