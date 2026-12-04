# Original character voice auditions

Jesse rejects the earlier Edge-TTS listening voices as bored, too human and lacking enthusiasm/personality. This pass uses Voicebox's already downloaded Qwen VoiceDesign 1.7B engine, via its published local OpenAPI endpoints, with newly created project-scoped original identities. No existing profile was edited and no real or copyrighted-character voice was cloned.

- Direction: `public/production/voice-direction-r3.json`.
- Audition manifest: `public/production/voice-auditions-r3.json`.
- Review: http://localhost:5329/voices-r3.html
- Preserve clean sources, Voicebox effect versions and separately level-matched audition copies.
- Per-line `instruct` is used for delivery. `personality: false` avoids the separate LLM rewriting the script.
- Fuzz: 4.88s; Gruff: 1.6s; shelf: 2.4s. Initial six raw/effected WAVs are finite, non-silent and below full scale. These are technical facts, not an enthusiasm/character judgment.
- Whisper recovered both Fuzz sentences and Gruff's line in clean and hardware versions. Both shelf transcripts read “Again, I like that one” instead of “Again? I liked that one.” Check the final /d/ by human audition; do not silently change the script or certify perfect intelligibility from ASR.
- The assistant cannot subjectively listen in this session. Only Jesse's audition can approve personality, warmth, comic intention and hardware treatment. New voices are not locked to final animation or labeled CHIMERA singing.

## Skills/tools considered

Installed Talkcraft's relevant section is optional Fish Audio TTS (`SKILL.md` §②, scheme B). Its trimming and CPU timing stages operate on performances; they do not invent a new character identity or make a bored read enthusiastic. Its automatic pause compression is unsuitable for the deliberate listening/comedy rests here.

Voicebox exposes text-designed voices and per-generation delivery control in the current local API. Its personality feature rewrites words, which is distinct from vocal performance control. Source: https://github.com/jamiepine/voicebox/blob/main/docs/content/docs/overview/introduction.mdx .

The official ElevenLabs `text-to-speech` skill was also verified as an available alternative (skills.sh showed 26.9K installs and 602 repository stars at lookup); it was not installed and no paid-provider onboarding or API request was started. No new external service is required to audition the local route first.
