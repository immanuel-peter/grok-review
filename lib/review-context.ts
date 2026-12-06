import { createHash } from "node:crypto";
import type { GitHubPullRequest, GitHubPullRequestFile } from "@/lib/github";
import {
  getReasoningEffort,
  REVIEW_AGENT_INSTRUCTIONS,
  SUBMIT_REVIEW_SCHEMA_JSON,
} from "@/lib/review-agent";

function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function buildReviewCacheKey({
  owner,
  repo,
  pullRequest,
  files,
  model,
  instructions = REVIEW_AGENT_INSTRUCTIONS,
  reasoningEffort = getReasoningEffort(),
  schema = SUBMIT_REVIEW_SCHEMA_JSON,
}: {
  owner: string;
  repo: string;
  pullRequest: GitHubPullRequest;
  files: GitHubPullRequestFile[];
  model: string;
  instructions?: string;
  reasoningEffort?: string;
  schema?: string;
}): string {
  const sortedFingerprint = files
    .map((file) => {
      const patchHash = hashText(file.patch ?? "").slice(0, 12);
      return `${file.filename}:${file.status}:${file.changes}:${patchHash}`;
    })
    .sort()
    .join("|");

  const diffFingerprint = hashText(sortedFingerprint).slice(0, 20);
  const behaviorFingerprint = hashText(
    JSON.stringify({ instructions, reasoningEffort, schema }),
  ).slice(0, 12);

  return [
    "pr-review",
    behaviorFingerprint,
    owner,
    repo,
    String(pullRequest.number),
    pullRequest.head.sha,
    model,
    diffFingerprint,
  ].join(":");
}

export function computePromptHash(prompt: string): string {
  return hashText(prompt);
}
