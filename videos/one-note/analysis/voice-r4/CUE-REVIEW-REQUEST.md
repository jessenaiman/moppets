# Cue — requested character-performance review

Jesse explicitly asks Cue in the Herdr desktop app to review this work, using the skills used in its creation as references. You already know the Moppet lore; use your knowledge critically, not this packet as a substitute for canon. This is a peer review of the voice auditions and their scene intention, not certification of a finished film.

## Review the actual current work

- Latest auditions: http://localhost:5329/voices-r3.html
- Previous comparison: http://localhost:5329/voices-r3.html?previous=1
- Current manifest: `public/production/voice-auditions-r4.json`.
- Current directions: `public/production/voice-direction-r4.json`.
- Story context: `EPISODE-SCRIPT.md`, scene 06, and http://localhost:5329/storyboard.html#shelf-answer .
- New clean and hardware WAVs: `public/audio/voice-r4/`.
- Shelf's preserved approved B: `public/audio/voice-r3/shelf-hardware-matched.wav`.
- Technical evidence and limitations: `analysis/voice-r4/README.md`, `technical-check.json`, loudness reports and transcripts in that directory.

All relative paths are under `/run/media/jesse/Speedy/Work/moppet-choir/videos/one-note/`.

## Skills and actual tools used — please read as review references

1. **video-shotcraft:video-shotcraft** — `/home/jesse/.codex/skills/video-shotcraft/SKILL.md`. Overall film direction, shot cards, motivated camera moves, recipe timing, sound/beat intention. The storyboard applies it to an original narrative rather than a product advert. Do not pretend these audition WAVs are a completed Shotcraft film.
2. **video-talkcraft** — `/home/jesse/.codex/skills/video-talkcraft/SKILL.md`, especially section ② audio routes. Consulted for voice workflow: supplied finished performance is the default; optional Fish Audio TTS was considered, NOT used. Trimming/alignment do not fix character acting, and deliberate comedy/listening pauses must not be compressed away. No Talkcraft template/runtime was installed or used to synthesize these voices.
3. **ffmpeg-skill:ffmpeg-skill** — `/home/jesse/.agents/skills/ffmpeg-skill/SKILL.md`. Its `scripts/loudness.py` produced separate two-pass audition copies targeting -20 LUFS / -2 dBTP. All four new reports say verified. Clean sources remain intact. Level matching is not evidence of good acting.
4. **gflow:gflow-cli** — `/home/jesse/.codex/plugins/cache/gflow-cli/gflow/0.111.0/skills/gflow-cli/SKILL.md`. Used for the separate original 8s, 360p Omni 1.2 Flash wrong-connector source-motion trial, NOT the recurring cast voices. Relevant only if you also inspect that contextual visual candidate in the storyboard; it is not a final freeze/ink edit or final-film approval.
5. **Voicebox Qwen VoiceDesign 1.7B** — the actual voice tool, NOT an installed Talkcraft skill. Existing local model, public local API `http://127.0.0.1:17600`. Original text-designed profiles, per-line `instruct`, `personality: false` so the script is not LLM-rewritten. Separate Voicebox effect versions supply B. No performer imitation or cloning. Source documentation: https://github.com/jamiepine/voicebox/blob/main/docs/content/docs/overview/introduction.mdx . Generation orchestration is `tools/build_voice_auditions.py --revision r4`.

Built-in image generation was used for the new storyboard keyframes; it was not voice synthesis. Do not attribute new keyframe art to Flow or claim the voice tests are CHIMERA singing.

## Jesse's specific audition decisions — preserve these

- **Fuzz:** B sound selected, but never laughing. A guitar soloist in his own head: every note is right, just plug more in. R4 reuses his existing R3 voice profile and identical B effect chain, but new words/delivery: “That's the one. Plug another in.” Script intro now “I've got one,” not yet rendered in this short reply audition. Check that the performance is absolutely convinced, not joking at himself, apologizing, or performing a giggle.
- **Gruff:** less mournful droop, more affectionate Moppet warmth, retaining the big full sound. New original design plus less pitch lowering (-1 vs -3 semitones). Line remains “Then that's the one.” Check buoyancy, resonance and attentive friendship, not sleepy human narration or volume as a substitute for warmth.
- **Shelf:** Jesse approves R3 B as mechanical and unique enough. Exact file/hash preserved. Do not regenerate or change it just to match the new voices.

## Review requirements

Use actual listening if you can access audio perception. If you cannot, explicitly report audio personality/warmth/no-laughter as UNVERIFIED; playing sound into the room, reading waveforms or transcribing is not subjective listening evidence. Splice cannot subjectively hear these samples in this session and has not declared them great or approved.

Whisper recovers Fuzz's supplied words. It hears Gruff's initial “Then” as “And” in both versions; please check the actual sound rather than silently rewriting words or automatically regenerating. Fuzz is 2.00s, Gruff 1.76s; these are short isolated auditions, not the rebuilt 19-second scene mix. The old mix and silent workbench remain outdated comparison material.

Return a candid per-character KEEP / REVISE / UNVERIFIED verdict with specific performance notes and any P0/P1/P2 issues. Separate lore, acting and technical checks. Do not mark the whole film approved. Read-only review: no profile edits, new generation, spending, engine changes or modifications to existing production assets. No additional subagents. If you save notes, use only `analysis/voice-r4/CUE-REVIEW.md`. Send the verdict or note path back to Splice with `hc send t21`.
