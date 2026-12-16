import { execSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

function safeExec(command, cwd, timeout = 120000) {
  try {
    const output = execSync(command, {
      cwd,
      encoding: "utf8",
      timeout,
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32" ? "powershell.exe" : undefined
    });
    return { ok: true, output: output.trim() };
  } catch (error) {
    // npm outdated/audit return non-zero when they find issues; still capture output.
    const stdout = (error.stdout || "").toString().trim();
    const stderr = (error.stderr || "").toString().trim();
    const output = stdout || stderr || String(error.message || error);
    return { ok: false, output, code: error.status ?? 1 };
  }
}

export function readPackageJson(targetRepo) {
  const file = join(targetRepo, "package.json");
  if (!existsSync(file)) return null;
  const raw = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  return JSON.parse(raw);
}

export function scanOutdatedDeps(targetRepo) {
  const pkg = readPackageJson(targetRepo);
  if (!pkg) return { name: "outdated_deps", ok: false, items: [], note: "No package.json found" };
  const result = safeExec("npm outdated --json", targetRepo, 120000);
  let parsed = {};
  try { parsed = result.output ? JSON.parse(result.output) : {}; } catch { parsed = {}; }
  const items = Object.entries(parsed).map(([name, info]) => ({
    type: "outdated_dep",
    name,
    current: info.current ?? null,
    wanted: info.wanted ?? null,
    latest: info.latest ?? null,
    severity: "low"
  }));
  return {
    name: "outdated_deps",
    ok: true,
    items,
    note: items.length ? `Found ${items.length} outdated dependency(ies)` : "No outdated dependencies detected (or npm unavailable)"
  };
}

export function scanAudit(targetRepo) {
  const pkg = readPackageJson(targetRepo);
  if (!pkg) return { name: "npm_audit", ok: false, items: [], note: "No package.json found" };
  const result = safeExec("npm audit --json", targetRepo, 120000);
  let parsed = {};
  try { parsed = result.output ? JSON.parse(result.output) : {}; } catch { parsed = {}; }
  const vulns = parsed.vulnerabilities ? Object.entries(parsed.vulnerabilities) : [];
  const items = vulns.slice(0, 20).map(([name, info]) => ({
    type: "vulnerability",
    name,
    severity: info.severity || "unknown",
    via: Array.isArray(info.via) ? info.via.filter(v => typeof v === "string").slice(0, 3) : []
  }));
  return {
    name: "npm_audit",
    ok: true,
    items,
    note: items.length ? `Found ${items.length} vulnerability item(s)` : "No vulnerabilities reported (or npm unavailable)"
  };
}

function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist" || entry.name === "state" || entry.name === "runs") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

export function scanTodos(targetRepo) {
  const files = existsSync(targetRepo) ? walkFiles(targetRepo) : [];
  const items = [];
  for (const file of files) {
    let text;
    try { text = readFileSync(file, "utf8"); } catch { continue; }
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      const m = line.match(/\b(TODO|FIXME)\b[:\s-]*(.*)/);
      if (m) {
        items.push({
          type: "todo",
          file: relative(targetRepo, file).replace(/\\/g, "/"),
          line: i + 1,
          tag: m[1],
          text: m[2].trim().slice(0, 120) || "(no description)"
        });
      }
    });
    if (items.length >= 50) break;
  }
  return { name: "todos", ok: true, items, note: `Found ${items.length} TODO/FIXME item(s)` };
}

export function scanMissingScripts(targetRepo) {
  const pkg = readPackageJson(targetRepo);
  const scripts = pkg?.scripts || {};
  const recommended = ["test", "lint"];
  const items = recommended.filter(s => !scripts[s]).map(s => ({
    type: "missing_script",
    name: s,
    severity: "low",
    note: `package.json is missing a \"${s}\" script`
  }));
  return { name: "missing_scripts", ok: true, items, note: items.length ? `Missing scripts: ${items.map(i => i.name).join(", ")}` : "Recommended scripts present" };
}

export async function scanSonarIssues() {
  const base = process.env.SONARQUBE_URL || process.env.SONAR_HOST_URL;
  const token = process.env.SONARQUBE_TOKEN || process.env.SONAR_TOKEN;
  const project = process.env.SONARQUBE_PROJECT_KEY || process.env.SONAR_PROJECT_KEY;
  if (!base || !token || !project) {
    return { name: "sonarqube", ok: true, items: [], note: "SonarQube not configured (set SONARQUBE_URL, SONARQUBE_TOKEN, SONARQUBE_PROJECT_KEY to enable)" };
  }
  const url = `${base.replace(/\/$/, "")}/api/issues/search?componentKeys=${encodeURIComponent(project)}&statuses=OPEN,CONFIRMED&ps=20`;
  const auth = Buffer.from(`${token}:`).toString("base64");
  try {
    const res = await fetch(url, { headers: { Authorization: `Basic ${auth}` } });
    if (!res.ok) return { name: "sonarqube", ok: false, items: [], note: `SonarQube API error: ${res.status}` };
    const data = await res.json();
    const items = (data.issues || []).map(issue => ({
      type: "sonar_issue",
      key: issue.key,
      severity: issue.severity,
      rule: issue.rule,
      message: issue.message,
      component: issue.component
    }));
    return { name: "sonarqube", ok: true, items, note: `Fetched ${items.length} open SonarQube issue(s)` };
  } catch (error) {
    return { name: "sonarqube", ok: false, items: [], note: `SonarQube fetch failed: ${error.message}` };
  }
}

export function runRepoCheck(targetRepo, command) {
  return safeExec(command, targetRepo, 180000);
}
