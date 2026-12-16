import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

export function nowIso() {
  return new Date().toISOString();
}

export function statePath(stateDir) {
  return join(stateDir, "night-shift-state.json");
}

export function loadState(stateDir) {
  const file = statePath(stateDir);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8"));
}

export function saveState(stateDir, state) {
  ensureDir(stateDir);
  const file = statePath(stateDir);
  const tmp = `${file}.tmp`;
  const next = { ...state, lastUpdatedAt: nowIso() };
  writeFileSync(tmp, JSON.stringify(next, null, 2));
  renameSync(tmp, file);
  return next;
}

export function clearState(stateDir) {
  const file = statePath(stateDir);
  if (existsSync(file)) {
    const backup = file.replace(/\.json$/, `.backup-${Date.now()}.json`);
    renameSync(file, backup);
    return backup;
  }
  return null;
}

export function createInitialState({ targetRepo, maxCycles, cycleMinutes, demo }) {
  return {
    version: 1,
    runId: `night-shift-${Date.now()}`,
    startedAt: nowIso(),
    status: "running",
    targetRepo,
    demo: Boolean(demo),
    maxCycles,
    cycleMinutes,
    cycle: 1,
    phase: "scan", // scan -> plan -> execute -> verify -> report -> sleep -> scan ...
    findings: [],
    tasks: [],
    currentTaskIndex: 0,
    completedTasks: [],
    failedTasks: [],
    verifications: [],
    reports: [],
    lastCompletedStep: null,
    lastError: null,
    history: []
  };
}
