# Opening composition checkpoint

The story brief is approved. These are original static framing candidates within the established practical-hardware lighting direction, not final scene or motion approval.

- Compare: http://localhost:5329/opening-styleframes.html
- A: `public/art/styleframes/opening-room-first-v2.png` establishes the friends, room and terminal together. The first attempt remains available for comparison. Fuzz's relative height improved; exact projected DU scale remains unchecked.
- B: `public/art/styleframes/opening-terminal-first-v1.png` brings the screen and Fuzz closer. The tight crop cannot establish full-body scale. Eyeline and acting remain motion-stage work.
- Recommendation: A wide, then B for the status change. The story should establish who cares before showing what alarms them.
- All three generated images are 1672×941. They are not native 4K. Full prompts, reference roles, critiques and static display polygons are recorded in `opening-prompts.json`; dimensions and byte hashes are in `files.json`.

## Observed checks

The local comparison and scene board returned HTTP 200. Browser controls switched the terminal to `200 OK`, enabled mask outlines and toggled the separate LCD-light test. Images completed loading with nonzero dimensions.

The reviewer personally inspected these 1920×1080 browser captures:

- `out/qa/opening-comparison-v1.png`: both compositions and review controls visible.
- `out/qa/opening-insert-200-plane-test.png`: status text remains inside the CRT; separate CRT/LCD outlines follow the candidate display planes without covering Fuzz's circular speaker.
- `out/qa/opening-wide-v2-frame.png`: smaller Fuzz remains grounded and readable in the room composition.

These checks do not validate motion tracking, camera parallax, beat synchronization, voice performance, exact scale or final canon accuracy. No new motion was ordered and no shot timing was changed. Opening order/composition is the next creative checkpoint.
