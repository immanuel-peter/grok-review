import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { ReviewStatsSchema } from "@/lib/structured-review";

const ROOT = process.cwd();
const dbSql = readFileSync(path.join(ROOT, "db.sql"), "utf8");
const reviewCacheSource = readFileSync(
  path.join(ROOT, "lib/review-cache.ts"),
  "utf8",
);

function extractCreateTableColumns(sql: string): Set<string> {
  const match = sql.match(
    /CREATE TABLE IF NOT EXISTS pr_review_cache\s*\(([\s\S]*?)\n\);/i,
  );
  assert.ok(match, "Expected CREATE TABLE IF NOT EXISTS pr_review_cache");
  const columns = new Set<string>();
  for (const rawLine of match[1].split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("--")) continue;
    const colMatch = line.match(/^([a-z_][a-z0-9_]*)\s+/i);
    if (colMatch) columns.add(colMatch[1]);
  }
  return columns;
}

function extractColumnList(source: string, pattern: RegExp): string[] {
  const match = source.match(pattern);
  assert.ok(match, `Expected query matching ${pattern}`);
  return match[1]
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

describe("pr_review_cache schema", () => {
  it("keeps DDL exclusively in db.sql with no inline CREATE TABLE in lib/review-cache.ts", () => {
    assert.doesNotMatch(
      reviewCacheSource,
      /CREATE TABLE/i,
      "lib/review-cache.ts must execute db.sql rather than duplicating CREATE TABLE DDL",
    );
  });

  it("declares every column selected or inserted by lib/review-cache.ts in db.sql", () => {
    const tableColumns = extractCreateTableColumns(dbSql);
    const selectedColumns = extractColumnList(
      reviewCacheSource,
      /SELECT([\s\S]*?)FROM pr_review_cache/i,
    );
    const insertedColumns = extractColumnList(
      reviewCacheSource,
      /INSERT INTO pr_review_cache\s*\(([\s\S]*?)\)/i,
    );

    for (const col of [...selectedColumns, ...insertedColumns]) {
      assert.ok(
        tableColumns.has(col),
        `Column "${col}" used in lib/review-cache.ts is missing from db.sql`,
      );
    }
  });

  it("includes idempotent ADD COLUMN IF NOT EXISTS migrations in db.sql for optional columns", () => {
    assert.match(
      dbSql,
      /ALTER TABLE pr_review_cache ADD COLUMN IF NOT EXISTS review_json JSONB/i,
    );
    assert.match(
      dbSql,
      /ALTER TABLE pr_review_cache ADD COLUMN IF NOT EXISTS review_stats JSONB/i,
    );
  });
});

describe("ReviewStatsSchema", () => {
  it("accepts valid stats and rejects corrupt cached JSONB", () => {
    assert.equal(
      ReviewStatsSchema.safeParse({ tokens: 1200, durationMs: 4500 }).success,
      true,
    );
    assert.equal(ReviewStatsSchema.safeParse(null).success, false);
    assert.equal(
      ReviewStatsSchema.safeParse({ tokens: "1200", durationMs: 4500 }).success,
      false,
    );
    assert.equal(ReviewStatsSchema.safeParse({}).success, false);
  });
});
