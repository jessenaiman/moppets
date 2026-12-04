# Flow refusal — do not retry during cooldown

Gruff trial `gg01` was refused at `2026-12-03T05:16:21.101151Z` with `PUBLIC_ERROR_UNUSUAL_ACTIVITY` / HTTP403, `charged:no`, `retryable:false`, `next_action:wait`. Full response: `gg01-result.json`. No video file was returned. Do not label this a character-policy refusal or a bad prompt, and do not auto-retry, change profile, force headless, refresh authentication or otherwise try to route around the refusal.

The CLI prescribes a30–60-minute cooldown. Earliest30-minute boundary: `2026-12-03T05:46:21Z`; conservative60-minute boundary: `2026-12-03T06:16:21Z`. Do useful local edit/sound/matte work instead. Before a later new submission, check current time and reconcile the project if the outcome is uncertain. This specific refusal reports no charge, not an unknown billed job.

Observed balance before the first four video trials was21,997; a later read after ff01,ff02,ff03,pp01 was21,949. The48-credit observed delta matches their8+8+24+8 quoted credits. This is not a billing audit of unrelated account activity. Gruff refusal is separately reported as not charged.

New stills are not discarded: reviewed room/Fuzz/Gruff/paper plates remain available for local staging and layered animation. The full film is not complete, and the cooldown must not be presented as a successful generation.
