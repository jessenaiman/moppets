# Audio production

**Current episode update:** the material below describes the historical30-second export. The new roughly2½-minute404/200/paper-plan episode is not yet mixed or rendered. Current music direction and the actual CHIMERA route test are recorded in `SONG-CUT-PLAN.md`; the sample-accurate18.85-second chorus preview is `public/audio/chimera-autocomplete-chorus.wav`. The new60-second TTS study is explicitly superseded, not the longer soundtrack. No subjective listening approval is claimed.

## Final soundtrack

The final film uses newly generated Suno candidate 03, **We Came In With You**, including male lead, ensemble vocals and instruments. Four new candidates and their links/settings are recorded in `SONG.md` and `public/audio/songs.json`. No existing song or reference recording was uploaded.

`suno-song.wav` is the selected MP3 decoded to stereo 48 kHz PCM. `suno-song-30.wav` preserves the complete 30.44-second performance at tempo factor 1.0146666667, exactly 1,440,000 samples / 30 seconds. The FFmpeg skill mixes this with `action-effects.wav`, normalizes to -14 LUFS / -1.5 dBTP target, then exports H.264 / AAC in BT.709. Final measurements are in `out/check-final.json`.

`tools/finish_song.py` places paper-slide foley at accelerating card cues using measured internal peak offsets (0.335 / 0.145 seconds), and a marker gesture at 20.4 seconds. Source previews, CC0 licenses, attribution and hashes remain in `public/audio/sfx/`. These are not represented as our own recordings. No old TTS, procedural accompaniment or Flow clip audio is mixed into the final film.

The four waveform/motion channels are frequency-band RMS visualizers of the selected stereo mix, not isolated singer stems or phoneme animation. Subjective listening, measured beat-perfect cutting and sung-word lip synchronization are not claimed. The effects-only export is intentionally quiet and is not normalized to a music-platform loudness target.

## Historical preview sources — not used in final

`tools/make_audio.py` retains the initial prototype below. Do not run it for the final soundtrack: it would replace the final visualizer envelopes. These historical voices are not CHIMERA output.

All voice performances were newly generated for this short through the local Voicebox service. No existing voice recordings were imported.

| Character | Voice profile | Generated text | Generation ID |
|---|---|---|---|
| Spool | Test bella | Ah? Ah. Ahhh. | e69c67aa-c0b0-4cb0-b617-f6b3199b91e4 |
| Bram | Kokoro — bm_lewis | Bum. Bum, ba dum. | 8b630a47-a2c6-4ebd-9ebb-3b632d9cbb8d |
| Luma | Test bella | Ooh. La la la. | 7b266b3a-3c4f-40e3-8b21-7bc24ffc8872 |
| Tick | Kokoro — am_michael | Eep! That's staying. | ee7b75f7-1d82-4a1b-a41a-e5e181660240 |

`tools/make_audio.py` trims, resamples, pitches, places and reverberates those new takes. Tick uses a short squeak excerpt; “That's staying” is displayed as an annotation. These are processed TTS vocalizations, not a claim of a live sung choir or the app's CHIMERA output. Waveform graphics use per-frame RMS extracted from the actual timed voice stems.

The accompaniment is a newly composed 120 BPM procedural chamber-pop cue: plucked harmonic instruments, bass, bell melody and brushed noise percussion. C major seventh → A minor seventh → F major seventh → G seventh; sparse opening, layered middle, exact comic dropout from 20.1 to 22.1 seconds, closing cadence and final squeak. No stock music is embedded. This consciously departs from Shotcraft's bundled music default to make the music specific to the scene and its exact stop.

Procedural low impacts are identified as synthesis, not recorded foley. If Freesound assets are incorporated, their actual metadata and licenses live in `public/audio/sfx/`.

The Flow performance clip's generated audio is muted. The final soundtrack is assembled from the controlled local stems.
