# R5 — focused corrections after Cue's direct-listening review

The R4 review is preserved in `analysis/voice-r4/CUE-REVIEW.md` with attribution. It keeps Fuzz R4 B and Shelf R3 B, requests Gruff revision and the missing Fuzz opener, and identifies the need to interleave Shelf phrases around Fuzz's reply.

## Changes

- New Fuzz opener “I've got one.”, using the existing profile and exactly the kept B effect chain. This is a new performance, not automatically approved by approval of the reply.
- One new original Gruff design/performance targets an intact voiced TH in THEN and more elastic cable-creature warmth. Same R4 effects isolate the performance correction. No word-level fade, onset trimming or volume-based phonetic repair.
- Kept Fuzz reply and full Shelf B files remain exactly unchanged.
- Shelf split measured with FFmpeg skill `silence.py --list`, not automatic pause removal: the phrase gap is 0.943–1.430s at -38dBFS. Split at 1.180s with `cut.py --accurate`, yielding 1.180s “Again?” and 1.220s second-phrase derivatives. The source has not been rewritten. Concatenating both derivative PCM payloads reproduces all 57,600 original samples exactly; see `shelf-split-check.json`.

The split derivatives are `public/audio/scene06-r5/shelf-again.wav` and `shelf-liked.wav`. Their complete tails/leads remain present. They must be auditioned in scene before final mixing; mathematical reconstruction is not a substitute for listening to the join. Do not squeeze Fuzz's two-second reply into the original half-second gap. Intended scene starts remain +6.25s Shelf first part, +8.00s Fuzz reply, +10.70s Shelf second part, then Gruff after a listening pocket. These are scene-local timestamps, not source timestamps. Actual source word onset includes retained padding.

Review URL: http://localhost:5329/voices-r3.html . `?revision=r4` and `?previous=1` retain comparisons. The old 19s mix and silent workbench remain unchanged; this pass does not claim the full Scene 06 audio or final film is assembled. Only the missing opener and Gruff correction are generated. Splice cannot subjectively hear; request a focused Cue listening check rather than self-approving.
