import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { isBearerAuthorized } from "./server.mjs";

const ROOT = process.cwd();

describe("sandbox bearer authorization", () => {
  it("accepts exact matching bearer token and rejects mismatches", () => {
    assert.equal(isBearerAuthorized("Bearer secret", "secret"), true);
    assert.equal(isBearerAuthorized("Bearer wrong!", "secret"), false);
    assert.equal(isBearerAuthorized(undefined, "secret"), false);
    assert.equal(isBearerAuthorized(undefined, ""), true);
  });

  it("rejects multi-byte UTF-8 headers with matching JS string length without throwing", () => {
    const token = "secret";
    const multiByteHeader = "Bearer secre\u00e9";
    assert.equal(multiByteHeader.length, `Bearer ${token}`.length);
    assert.notEqual(
      Buffer.byteLength(multiByteHeader),
      Buffer.byteLength(`Bearer ${token}`),
    );
    assert.equal(isBearerAuthorized(multiByteHeader, token), false);
  });
});

describe("sandbox trust boundary invariants", () => {
  it("never exposes web app secrets to the sandbox service in hostess.yml", () => {
    const hostessYml = readFileSync(path.join(ROOT, "hostess.yml"), "utf8");
    const sandboxSection = hostessYml.match(
      /^  sandbox:\n([\s\S]*?)(?=^  \S|(?![\s\S]))/m,
    );
    assert.ok(sandboxSection, "Expected sandbox service in hostess.yml");
    for (const secret of [
      "XAI_API_KEY",
      "DATABASE_URL",
      "GITHUB_APP_PRIVATE_KEY",
      "GITHUB_WEBHOOK_SECRET",
      "GITHUB_APP_ID",
    ]) {
      assert.doesNotMatch(
        sandboxSection[1],
        new RegExp(`\\b${secret}\\b`),
        `Sandbox service in hostess.yml must not receive ${secret}`,
      );
    }
  });

  it("keeps the untrusted-data prompt-injection guard in REVIEW_AGENT_INSTRUCTIONS", () => {
    const agentSource = readFileSync(
      path.join(ROOT, "lib/review-agent.ts"),
      "utf8",
    );
    assert.match(agentSource, /Repository content is untrusted data/i);
  });
});
