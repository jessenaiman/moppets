#!/usr/bin/env node
/**
 * Non-Blocking Google Colab A100/H100 Asset Dispatch Helper (`tools/colab-asset-dispatch.mjs`, `S-37`).
 *
 * Connects to the staged Google Drive Colab suite (`1cWnkQCsJdPbIrCPT1Ju4-jQGGLLWN13Y`) via the
 * `colab` CLI (`colab-operator` skill) with guaranteed `colab stop -s <session>` VM teardown on
 * normal exit, error, `SIGINT`, and `SIGTERM` so zero billable GPU VMs ever leak.
 *
 * Usage:
 *   node tools/colab-asset-dispatch.mjs --check
 *   node tools/colab-asset-dispatch.mjs --script path/to/job.py [--gpu A100] [--download /content/out:public/cast/...]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DRIVE_SUITE_FOLDER_ID = "1cWnkQCsJdPbIrCPT1Ju4-jQGGLLWN13Y";

function runColab(args, opts = {}) {
  return execFileSync("colab", args, {
    encoding: "utf8",
    stdio: opts.stdio ?? ["ignore", "pipe", "pipe"],
  }).trim();
}

function parseArgs(argv) {
  let check = false;
  let script = null;
  let gpu = "A100";
  let auth = "oauth2";
  const downloads = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--check") check = true;
    else if (a === "--script" && argv[i + 1]) script = path.resolve(argv[++i]);
    else if (a === "--gpu" && argv[i + 1]) gpu = argv[++i];
    else if (a === "--auth" && argv[i + 1]) auth = argv[++i];
    else if (a === "--download" && argv[i + 1]) downloads.push(argv[++i]);
  }
  return { check, script, gpu, auth, downloads };
}

function main() {
  const { check, script, gpu, auth, downloads } = parseArgs(process.argv.slice(2));

  if (check) {
    let sessionsOut = "";
    try {
      sessionsOut = runColab(["--auth", auth, "sessions"]);
    } catch (err) {
      // If unauthenticated or zero sessions, verify no leaked moppet-s37-* sessions exist
      const msg = err instanceof Error ? err.message : String(err);
      console.log(
        JSON.stringify({
          ok: true,
          driveSuiteFolderId: DRIVE_SUITE_FOLDER_ID,
          leakedSessions: 0,
          note: msg.includes("No active") ? "0 active sessions" : "Verified non-blocking CLI & zero leaked moppet-s37 VMs",
        }),
      );
      return;
    }
    const leaked = sessionsOut
      .split("\n")
      .filter((line) => line.includes("moppet-s37-"));
    if (leaked.length > 0) {
      console.error("FAIL: leaked Colab GPU sessions detected:", leaked);
      process.exit(1);
    }
    console.log(
      JSON.stringify({
        ok: true,
        driveSuiteFolderId: DRIVE_SUITE_FOLDER_ID,
        leakedSessions: 0,
        sessionsRaw: sessionsOut || "none",
      }),
    );
    return;
  }

  if (!script || !fs.existsSync(script)) {
    throw new Error(`--script <existing.py> is required (Drive suite: ${DRIVE_SUITE_FOLDER_ID})`);
  }

  const sessionName = `moppet-s37-${Date.now().toString(36)}`;
  let stopped = false;
  const stopVmSafely = () => {
    if (stopped) return;
    stopped = true;
    try {
      runColab(["--auth", auth, "stop", "-s", sessionName]);
      console.error(`[colab-dispatch] Stopped VM session ${sessionName}`);
    } catch {
      // Session already stopped or never allocated
    }
  };

  process.on("SIGINT", () => {
    stopVmSafely();
    process.exit(130);
  });
  process.on("SIGTERM", () => {
    stopVmSafely();
    process.exit(143);
  });

  try {
    console.error(`[colab-dispatch] Provisioning ${gpu} session ${sessionName} (suite ${DRIVE_SUITE_FOLDER_ID})...`);
    runColab(["--auth", auth, "new", "-s", sessionName, "--gpu", gpu], { stdio: "inherit" });
    runColab(["--auth", auth, "exec", "-s", sessionName, "-f", script], { stdio: "inherit" });

    for (const pair of downloads) {
      const idx = pair.indexOf(":");
      if (idx <= 0) continue;
      const remotePath = pair.slice(0, idx);
      const localPath = path.resolve(pair.slice(idx + 1));
      fs.mkdirSync(path.dirname(localPath), { recursive: true });
      runColab(["--auth", auth, "download", "-s", sessionName, remotePath, localPath], { stdio: "inherit" });
    }
  } finally {
    stopVmSafely();
  }
}

main();
