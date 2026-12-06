import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import type { GitHubPullRequest, GitHubPullRequestFile } from "@/lib/github";
import { buildReviewCacheKey } from "@/lib/review-context";

const basePr: GitHubPullRequest = {
  number: 42,
  title: "Test PR",
  body: null,
  html_url: "https://github.com/org/repo/pull/42",
  state: "open",
  draft: false,
  user: { login: "alice" },
  head: { sha: "a".repeat(40), ref: "feat" },
  base: { sha: "b".repeat(40), ref: "main" },
  additions: 1,
  deletions: 0,
  changed_files: 1,
};

const baseFiles: GitHubPullRequestFile[] = [
  {
    sha: "c".repeat(40),
    filename: "index.ts",
    status: "modified",
    additions: 1,
    deletions: 0,
    changes: 1,
    patch: "@@ -1 +1,2 @@\n a\n+b",
  },
];

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) out.push(...collectSourceFiles(full));
    else if (/\.(ts|tsx|mts)$/.test(entry) && !entry.includes(".test.")) {
      out.push(full);
    }
  }
  return out;
}

describe("buildReviewCacheKey", () => {
  it("invalidates automatically when instructions, reasoning effort, or schema change", () => {
    const base = buildReviewCacheKey({
      owner: "org",
      repo: "repo",
      pullRequest: basePr,
      files: baseFiles,
      model: "grok-4.5",
      instructions: "prompt A",
      reasoningEffort: "low",
      schema: '{"v":1}',
    });

    const changedPrompt = buildReviewCacheKey({
      owner: "org",
      repo: "repo",
      pullRequest: basePr,
      files: baseFiles,
      model: "grok-4.5",
      instructions: "prompt B",
      reasoningEffort: "low",
      schema: '{"v":1}',
    });

    const changedEffort = buildReviewCacheKey({
      owner: "org",
      repo: "repo",
      pullRequest: basePr,
      files: baseFiles,
      model: "grok-4.5",
      instructions: "prompt A",
      reasoningEffort: "high",
      schema: '{"v":1}',
    });

    const changedSchema = buildReviewCacheKey({
      owner: "org",
      repo: "repo",
      pullRequest: basePr,
      files: baseFiles,
      model: "grok-4.5",
      instructions: "prompt A",
      reasoningEffort: "low",
      schema: '{"v":2}',
    });

    assert.notEqual(base, changedPrompt);
    assert.notEqual(base, changedEffort);
    assert.notEqual(base, changedSchema);
  });

  it("reads GROK_MODEL in a single module instead of duplicating fallbacks", () => {
    const root = process.cwd();
    const files = [
      ...collectSourceFiles(path.join(root, "lib")),
      ...collectSourceFiles(path.join(root, "app")),
    ];
    const matches = files
      .filter((f) => readFileSync(f, "utf8").includes("GROK_MODEL"))
      .map((f) => path.relative(root, f));

    assert.deepEqual(matches, ["lib/review-agent.ts"]);
  });
});
