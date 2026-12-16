import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

function fmtItem(item) {
  if (item.type === "outdated_dep") return `- \`${item.name}\`: ${item.current ?? "?"} -> wanted ${item.wanted ?? "?"} (latest ${item.latest ?? "?"})`;
  if (item.type === "vulnerability") return `- \`${item.name}\` (${item.severity})${item.via?.length ? ` via ${item.via.join(", ")}` : ""}`;
  if (item.type === "todo") return `- ${item.tag} ${item.file}:${item.line} — ${item.text}`;
  if (item.type === "missing_script") return `- Missing script: \`${item.name}\``;
  if (item.type === "sonar_issue") return `- [${item.severity}] ${item.message} (${item.rule})`;
  return `- ${JSON.stringify(item)}`;
}

export function buildMorningReport(state) {
  const findings = state.findings || [];
  const completed = state.completedTasks || [];
  const failed = state.failedTasks || [];
  const resumes = (state.history || []).filter((h) => h.event === "resumed");
  const headline = failed.length === 0 ? "Mostly behaved itself." : "Did useful work, complained a little.";

  const lines = [];
  lines.push("# Night Shift Morning Report");
  lines.push("");
  lines.push(`**Run ID:** ${state.runId}`);
  lines.push(`**Target repo:** ${state.targetRepo}`);
  lines.push(`**Started:** ${state.startedAt}`);
  lines.push(`**Last update:** ${state.lastUpdatedAt || "n/a"}`);
  lines.push(`**Status:** ${state.status}`);
  lines.push(`**Mood:** ${headline}`);
  lines.push("");
  lines.push("## What happened while you were asleep");
  lines.push("");
  lines.push(`- Findings discovered: **${findings.length}**`);
  lines.push(`- Tasks completed: **${completed.length}**`);
  lines.push(`- Tasks needing attention: **${failed.length}**`);
  lines.push(`- Resume events: **${resumes.length}**`);
  lines.push("");

  if (state.agentSummary) {
    lines.push("## Morning Reporter summary");
    lines.push("");
    lines.push(String(state.agentSummary));
    lines.push("");
  }

  lines.push("## The 3 AM moment");
  lines.push("");
  if (resumes.length) {
    for (const event of resumes) {
      lines.push(
        `- ${event.at}: process resumed from phase \`${event.fromPhase}\` (task ${event.fromTaskIndex}/${event.totalTasks}). No panic. No repeated finished work.`
      );
    }
  } else {
    lines.push("- No crashes detected. The night was suspiciously peaceful.");
  }
  lines.push("");

  lines.push("## Findings");
  lines.push("");
  if (!findings.length) {
    lines.push("- No issues found. Either the repo is clean or the agents got optimistic.");
  } else {
    for (const item of findings.slice(0, 30)) lines.push(fmtItem(item));
    if (findings.length > 30) lines.push(`- ...and ${findings.length - 30} more.`);
  }
  lines.push("");

  lines.push("## Completed tasks");
  lines.push("");
  if (!completed.length) lines.push("- No tasks completed yet.");
  for (const task of completed) lines.push(`- [x] ${task.title}${task.detail ? ` — ${task.detail}` : ""}`);
  lines.push("");

  lines.push("## Needs your attention");
  lines.push("");
  if (!failed.length) lines.push("- Nothing urgent. Go get coffee.");
  for (const task of failed) lines.push(`- [ ] ${task.title}${task.error ? ` — ${task.error}` : ""}`);
  lines.push("");

  lines.push("## Verification");
  lines.push("");
  const checks = state.verifications || [];
  if (!checks.length) lines.push("- No verification commands were run.");
  for (const check of checks.slice(-10)) {
    lines.push(`- ${check.ok ? "PASS" : "FAIL"} \`${check.command}\`${check.note ? ` — ${check.note}` : ""}`);
  }
  lines.push("");

  lines.push("## Honest note");
  lines.push("");
  lines.push("- This run was automated. It logs every step and resumes after interruption, but you should still review changes before merging.");
  lines.push("- Check the SonarQube quality gate before shipping.");
  lines.push("");
  return lines.join("\n");
}

export function writeMorningReport(state, outDir) {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `morning-report-${state.runId}.md`);
  const content = buildMorningReport(state);
  writeFileSync(file, content, "utf8");
  return { file, content };
}
