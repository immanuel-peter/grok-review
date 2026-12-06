import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildValidLinesMap, parsePatch } from "@/lib/diff";
import { filterValidFileComments } from "@/lib/structured-review";

describe("parsePatch and buildValidLinesMap", () => {
  it("ignores a trailing newline without emitting a phantom context row", () => {
    const patch = "@@ -1,2 +1,3 @@\n line1\n+added\n line2\n";
    const rows = parsePatch(patch);
    assert.deepEqual(rows, [
      { kind: "hunk", text: "@@ -1,2 +1,3 @@" },
      { kind: "context", oldLine: 1, newLine: 1, text: "line1" },
      { kind: "add", newLine: 2, text: "added" },
      { kind: "context", oldLine: 2, newLine: 3, text: "line2" },
    ]);

    const valid = buildValidLinesMap([{ filename: "a.ts", patch }]);
    assert.deepEqual([...(valid.get("a.ts") ?? [])], [1, 2, 3]);
  });

  it("handles deletions, multi-hunk patches, and no-newline markers consistently", () => {
    const patch = [
      "@@ -10,3 +10,2 @@",
      " keep",
      "-removed",
      " after",
      "@@ -20,2 +19,3 @@",
      "+inserted",
      " tail",
      "\\ No newline at end of file",
    ].join("\n");

    const rows = parsePatch(patch);
    const renderedNewLines = rows
      .filter((r) => r.kind === "add" || r.kind === "context")
      .map((r) => r.newLine);
    const valid = buildValidLinesMap([{ filename: "b.ts", patch }]);

    assert.deepEqual(renderedNewLines, [10, 11, 19, 20]);
    assert.deepEqual([...(valid.get("b.ts") ?? [])], renderedNewLines);
  });

  it("omits files with no patch or only deleted lines", () => {
    const valid = buildValidLinesMap([
      { filename: "binary.png", patch: undefined },
      { filename: "deleted.ts", patch: "@@ -1,2 +0,0 @@\n-old1\n-old2" },
    ]);
    assert.equal(valid.size, 0);
  });
});

describe("filterValidFileComments", () => {
  it("snaps nearby lines without mutating the input comment object", () => {
    const valid = new Map([["a.ts", new Set([10, 11, 12])]]);
    const input = Object.freeze({
      path: "a.ts",
      line: 14,
      body: "off by two",
      severity: "high" as const,
    });

    const filtered = filterValidFileComments([input], valid, new Set(["a.ts"]));
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].line, 12);
    assert.equal(input.line, 14);
  });

  it("drops unknown files, out-of-range lines, and duplicates", () => {
    const valid = new Map([["a.ts", new Set([10])]]);
    const filtered = filterValidFileComments(
      [
        { path: "missing.ts", line: 10, body: "nope", severity: "low" },
        { path: "a.ts", line: 50, body: "too far", severity: "medium" },
        { path: "a.ts", line: 10, body: "real bug", severity: "critical" },
        { path: "a.ts", line: 10, body: "real bug", severity: "critical" },
      ],
      valid,
      new Set(["a.ts"]),
    );
    assert.deepEqual(filtered, [
      { path: "a.ts", line: 10, body: "real bug", severity: "critical" },
    ]);
  });
});
