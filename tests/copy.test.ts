import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const skip = new Set(["node_modules", "dist", "coverage", ".git", "docs"]);

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) files(full, out);
    else if (/\.(md|ts|js|css|html|svg|yml|example)$/.test(name)) out.push(full);
  }
  return out;
}

describe("copy", () => {
  it("does not use an em dash", () => {
    const hits = files(root).flatMap((file) => {
      const text = readFileSync(file, "utf8");
      if (!text.includes("\u2014")) return [];
      return [path.relative(root, file)];
    });
    expect(hits).toEqual([]);
  });
});
