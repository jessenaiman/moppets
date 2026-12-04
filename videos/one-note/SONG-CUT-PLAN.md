# Song passages and the CHIMERA ending

## Latest direction

**Chosen route:** use two sources, Four-Oh-Five and C. Do not add Already Done. Jesse's latest audition feedback rejects the existing CHIMERA voices and asks for sentiment and new autocomplete-mistake verses. The 18.85-second route test below is retained as a rejected final-performance candidate, not an approved ending. `DIRECTOR-CALL.md` contains the new lyric and restrained MIDI-scored/breathy performance direction. No replacement audio has yet been rendered or audition-approved.

Jesse requests 2–3 cut-up song passages across the approximately 2½-minute skit, then a real CHIMERA chorus at the end, like Autocomplete. Preserve the full source masters; do not use a continuous song as wallpaper or generate more competing songs.

This supersedes the earlier plan that sampled only Four-Oh-Five and excluded all C material. C's intact full master still remains available for its later standalone music video.

## Source roles — editorial candidates, not audition approval

| Source | Role in the story | Constraint |
| --- | --- | --- |
| `public/audio/hold-for-four-oh-five.mp3` |Home/holding motif and a held-loop joke while messages wait; return can warm the repair |Use only after source1:00. Rounded earlier windows are not final sung-word cut points. |
| `public/audio/hold-the-wrong-end-winner.mp3` |A short industrial boom-bap confidence surge during their furious attempts to be heard |Use a complete hook/phrase from a working copy; preserve the241-second original. Keep dialogue clear and do not imply an unrendered stem separation. |
| `/home/jesse/Downloads/01 - ALREADY DONE - Curtain Closed.mp3` |Optional third contrast: a brief confident entrance or mostly instrumental fragment that the scene immediately contradicts |Jesse liked its sound but rejected literal explanatory lyrics. Avoid importing a long expository verse simply to hit a three-song quota. Two good sources are better than a forced third. |

These are candidates selected from Jesse's supplied originals. The assistant cannot ingest audio in this session; source/lyric/energy evidence is not subjective listening. Every actual in/out needs a reversible EDL, phrase audition and a measured local-transient map. Final musical cuts should be motivated by story and complete phrases; comedy pauses need not sit on a continuously running grid.

## CHIMERA: actual engine, not relabeled TTS

The app already has an original `songs/autocomplete.song` and matching MIDI. Its chorus supplies a concrete route test for this ending. The original lead sheet is not being edited as part of the film. New output is rendered through the existing app's own WASM/planner/SingerCore/mix path into `out/chimera-autocomplete/`; no engine/voice changes or golden re-blessing.

Verified score structure from the actual loaded piece:

- 120 BPM; 0.4-second consonant lead-in and 0.6-second release tail.
- Repeated final chorus begins at beat 104, or source 52.4 seconds including lead-in.
- Finale begins at beat 136, or source 68.4 seconds.
- Piece ends after beat 140 plus tail, source 71.0 seconds.
- A complete last chorus is 16 seconds; last chorus plus finale/release is 18.6 seconds. These are score-derived windows, not a completed audio cut or audition claim.
- Actual score tracks: Cue, Clank, Watt, Gruff, Tabby and Neon. A 26-character visual ensemble must not be described as 26 separate synthesized singers unless we actually render those parts.

The existing chorus proved the render route but did not earn the final vocal or emotional role. Replace its text with the new episode-specific call-and-response, keeping one syllable per note and passing the actual parser/planner checks. Do not quietly replace a failed CHIMERA render with edge-tts and call it CHIMERA.

## Completed route test

Fresh output: `out/chimera-autocomplete/36-autocomplete.wav`, 71.0 seconds, six score tracks, engine report zero invalid samples. No app, score, MIDI, voice or engine files were modified. The final chorus/finale audition file is `public/audio/chimera-autocomplete-chorus.wav`: **18.850 seconds, stereo48kHz PCM,904800 sample frames**, finite/non-silent. Source52.15–71.0 preserves250ms before the chorus's score beat for consonants and the complete release.

The first packet-copy cut was74ms short. It was replaced using the FFmpeg skill's `--accurate` sample-precision path; reported duration error is now0ms. This verifies the edit length, not perceived intelligibility or final film synchronization. Provenance/hashes and the listening limitation are saved in `public/production/chimera-ending.json`. Listen on the read-only review page at `http://localhost:5329/cast-review.html` while its server runs.

## Ending performance

The friends try to complete a phrase before listening to its last word. Two wrong answers briefly overlap. Then they wait, answer each other and land a shared hook. Animate actual mouth mechanisms from the actual syllable/gesture timeline; Fuzz's LCD remains a display, not a human mouth. Keep raw voices and beatbox/effects separate where the render route permits.

Plan roughly16–19seconds of the ending for this chorus, with time for the final shared release and Fuzz's small extra-note button. The final audio/video edit point follows the actual performance, not a pre-imposed60-second file.

## Acceptance

- [x] Actual CHIMERA route-test output exists, is finite/non-silent, and has documented score/source provenance.
- [ ] Human audition verifies intelligibility, character and the transition from the selected song passages.
- [ ] Syllable/note and cue timing are valid; no false sung-lip-sync claim.
- [ ] Every used music passage has source in/out and destination positions; no clipped necessary words.
- [ ] No speech is masked by a chorus; no undesired generated-clip audio survives.
- [ ] Final mixed loudness, peaks, stream length and output cue offset are measured on the actual longer cut.
