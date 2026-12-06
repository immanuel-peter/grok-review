import type { GitHubPullRequestFile } from "@/lib/github";

export type DiffRow =
  | { kind: "hunk"; text: string }
  | { kind: "context"; oldLine: number; newLine: number; text: string }
  | { kind: "add"; newLine: number; text: string }
  | { kind: "del"; oldLine: number; text: string };

export type ValidLineMap = Map<string, Set<number>>;

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

export function parsePatch(patch: string): DiffRow[] {
  if (!patch) return [];

  const rows: DiffRow[] = [];
  let oldLine = 0;
  let newLine = 0;
  let inHunk = false;

  for (const line of patch.replace(/\n$/, "").split("\n")) {
    if (line.startsWith("@@")) {
      const match = HUNK_HEADER_RE.exec(line);
      oldLine = match ? Number(match[1]) : 0;
      newLine = match ? Number(match[2]) : 0;
      inHunk = Boolean(match);
      rows.push({ kind: "hunk", text: line });
    } else if (!inHunk || line.startsWith("\\")) {
      continue;
    } else if (line.startsWith("+")) {
      rows.push({ kind: "add", newLine: newLine++, text: line.slice(1) });
    } else if (line.startsWith("-")) {
      rows.push({ kind: "del", oldLine: oldLine++, text: line.slice(1) });
    } else if (line.startsWith(" ") || line === "") {
      rows.push({
        kind: "context",
        oldLine: oldLine++,
        newLine: newLine++,
        text: line.startsWith(" ") ? line.slice(1) : "",
      });
    }
  }

  return rows;
}

export function buildValidLinesMap(
  files: Pick<GitHubPullRequestFile, "filename" | "patch">[],
): ValidLineMap {
  const map: ValidLineMap = new Map();

  for (const file of files) {
    if (!file.patch) continue;
    const validLines = new Set<number>();

    for (const row of parsePatch(file.patch)) {
      if (row.kind === "add" || row.kind === "context") {
        validLines.add(row.newLine);
      }
    }

    if (validLines.size > 0) {
      map.set(file.filename, validLines);
    }
  }

  return map;
}
