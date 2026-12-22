# Studio 404 classification review

From the Moppet Choir root, run `bun run experiments/classification/server.ts` and open [the local page](http://127.0.0.1:5318/). This session started the same command in a temporary user service. Stop it with `systemctl --user stop studio404-review-01a28614` before starting another copy. No autostart was installed.

The app uses the local Gemini CLI. Confirm access with `gemini-api models get gemini-decision-2`. If necessary, use `gemini-api auth login`. The CLI's installed documentation is available through `gemini-api decide --help` and `gemini-api decide --schema`.

1. Pick an existing study or add a PNG, JPEG or WebP under 20 MB. The sample studies come from [the Midge and Zap proof](../../.beads/attachments/moppet-choir-5f7/). A checkout without these files starts with an empty picker.
2. Inspect the reference. Identify the exact feature and the evidence that would count for or against the claim. Use the viewer's left and right for image questions.
3. Choose **choice** for two or more competing labels, including an unclear option where appropriate. Use **noul** for yes or no. The noul value is the probability of yes. Confidence refers to the winning answer.
4. Expand **View request JSON**. Each Run sends the selected image and question to Google once. Changing fields, reviewing answers and adding images stay local.
5. Visually check each answer against the original before recording a decision. Expand the probabilities to see the request and response. Mark a correction by entering a different label. Explain what changed in the note. Edit & retry reuses the previous question and retains the earlier record.
6. The correction indicator counts the latest visual check for each attempt on this image. Unchecked attempts are excluded. Above 60%, pause and review the image, wording and labels together. This is a warning. Several wordings on the same picture cannot establish model accuracy on other pictures.
7. Export JSON for the current image to keep the raw responses, checked answers, timings and notes. The local database and imported files live in the Git-ignored [scratch directory](../../scratch/classification/). Unsaved drafts stay in the browser. Nothing writes to the character sheets or to the stage.

The [request builder](question.js) is shared by the JSON preview and the [server](server.ts). The server runs the CLI with a JSON body on stdin. It uses [Bun HTTP](https://bun.com/docs/runtime/http/server), [subprocesses](https://bun.com/docs/runtime/child-process) and [SQLite](https://bun.com/docs/runtime/sqlite).

## View comparisons

[Compare views](http://127.0.0.1:5318/views) keeps the selected reference crop and the corresponding model capture together. Use Pair images to add another angle or revision. Give a new build a distinct name. Select the same pose, camera direction, crop and figure scale where possible. Keep opposite sides separate. An unavailable view needs its own reference before it can be checked.

Use Add criterion for one visible detail. A run sends only the reference and that single question to Gemini Decision 2. Inspect the original, correct the reference label if needed, and separately record Match, Different or Unverified for the model. Each view groups attempts by feature name. Edit & retry preserves previous answers, puts the newest attempt back into Unchecked and leaves other features alone. Review the history under Questions and results. The reference correction rate compares checked labels against API answers. Differences in the model are counted separately.

This local page supports review alongside img2threejs. It does not advance forge steps or decide geometry, rig or release gates. The [Midge pilot](../../.beads/attachments/moppet-choir-ixh/) uses PhotoCraft MCP crops of the turnaround and archived model screenshots. The discovery capture is one moment of a performance, with a different camera angle from the neutral poses. Other image pairs can be added from prepared files. Use the original images for full-resolution checks.
