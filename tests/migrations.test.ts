import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MIGRATION_FILE, dollarQuote, historySql, parseMigrationName, readMigrations } from "../scripts/migration-history.mjs";

const root = join(__dirname, "..");
const migrationsDir = join(root, "supabase/migrations");
const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql"));

describe("migration files", () => {
  it("all follow the Supabase CLI naming rule", () => {
    for (const f of files) expect(f, f).toMatch(MIGRATION_FILE);
  });

  it("have unique versions", () => {
    const versions = files.map((f) => f.slice(0, 14));
    expect(new Set(versions).size).toBe(versions.length);
  });

  // From the organisations change onwards every migration ships with an undo script.
  it("have a rollback script from Phase 3 onwards", () => {
    for (const f of files.filter((f) => f >= "20261127")) {
      const down = f.replace(/\.sql$/, "_down.sql");
      expect(existsSync(join(root, "supabase/rollback", down)), `missing supabase/rollback/${down}`).toBe(true);
    }
  });
});

describe("migration history SQL", () => {
  it("parses version and name", () => {
    expect(parseMigrationName("20261130000000_judging_progress.sql")).toEqual({
      version: "20261130000000",
      name: "judging_progress",
    });
    expect(parseMigrationName("2026_bad.sql")).toBeNull();
    expect(parseMigrationName("20261130000000_Bad-Name.sql")).toBeNull();
  });

  it("picks a dollar-quote tag that isn't in the text", () => {
    expect(dollarQuote("select 1;")).toBe("$migration$select 1;$migration$");
    expect(dollarQuote("as $migration$ x $migration$")).toBe("$migration1$as $migration$ x $migration$$migration1$");
  });

  it("records every migration once, in order, without overwriting", () => {
    const sql = historySql([
      { version: "20261102000000", name: "publish", sql: "select 2;" },
      { version: "20261030000000", name: "challenges", sql: "select 1;" },
    ]);
    expect(sql.indexOf("20261030000000")).toBeLessThan(sql.indexOf("20261102000000"));
    expect(sql.match(/on conflict \(version\) do nothing;/g)).toHaveLength(2);
    expect(sql).not.toMatch(/\b(drop|delete|truncate|update)\b/i);
    expect(sql).toContain("enable row level security");
  });

  it("reads the real migrations folder", () => {
    const all = readMigrations(migrationsDir);
    expect(all).toHaveLength(files.length);
    expect(all.every((m: { sql: string }) => m.sql.length > 0)).toBe(true);
  });
});
