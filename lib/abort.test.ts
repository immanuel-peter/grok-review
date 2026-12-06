import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { fetchPullRequestWithFiles } from "@/lib/github";
import { createSandboxWorkspace } from "@/lib/sandbox";

describe("AbortSignal propagation", () => {
  it("aborts fetchPullRequestWithFiles immediately when signal is aborted", async () => {
    const originalFetch = globalThis.fetch;
    let receivedSignal: AbortSignal | undefined;
    globalThis.fetch = (async (_input, init) => {
      receivedSignal = init?.signal ?? undefined;
      if (receivedSignal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      throw new Error("fetch was called without checking signal");
    }) as typeof fetch;

    try {
      const controller = new AbortController();
      controller.abort();
      await assert.rejects(
        () => fetchPullRequestWithFiles("vercel", "ms", 250, { signal: controller.signal }),
        (err: unknown) => err instanceof Error && err.name === "AbortError",
      );
      assert.equal(receivedSignal, controller.signal);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("aborts createSandboxWorkspace immediately when signal is aborted", async () => {
    const originalFetch = globalThis.fetch;
    const originalUrl = process.env.SANDBOX_URL;
    process.env.SANDBOX_URL = "http://127.0.0.1:8080";
    let receivedSignal: AbortSignal | undefined;
    globalThis.fetch = (async (_input, init) => {
      receivedSignal = init?.signal ?? undefined;
      if (receivedSignal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      throw new Error("fetch was called without checking signal");
    }) as typeof fetch;

    try {
      const controller = new AbortController();
      controller.abort();
      await assert.rejects(
        () =>
          createSandboxWorkspace({
            owner: "vercel",
            repo: "ms",
            pullNumber: 250,
            baseSha: "a".repeat(40),
            signal: controller.signal,
          }),
        (err: unknown) => err instanceof Error && err.name === "AbortError",
      );
      assert.equal(receivedSignal, controller.signal);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalUrl === undefined) delete process.env.SANDBOX_URL;
      else process.env.SANDBOX_URL = originalUrl;
    }
  });

  it("PullReviewClient creates an AbortController and passes signal to /api/review", () => {
    const clientSource = readFileSync(
      path.join(process.cwd(), "app/[owner]/[repo]/pull/[pullNumber]/pull-review-client.tsx"),
      "utf8",
    );
    assert.match(clientSource, /new AbortController\(\)/);
    assert.match(clientSource, /signal:\s*controller\.signal/);
  });
});
