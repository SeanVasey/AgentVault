import assert from "node:assert/strict";
import test from "node:test";
import { unzipSync } from "fflate";
import { exportSkillZip } from "../lib/skill-export.ts";
import { markdownMetadata, scanSkillArchive } from "../lib/skill-import.ts";

const skill = {
  kind: "skill",
  status: "ready",
  slug: "review-2",
  description: 'Check a "mix": stems, #1 and #2.',
  content: "# Review\n\nCompare stems at matched loudness.\n",
} as const;

test("portable ZIP round-trips through the vault as exactly one canonical skill", async () => {
  const input = { ...skill, exportPath: "../../untrusted", files: ["setup.sh"] };
  const { fileName, blob } = exportSkillZip(input);
  assert.equal(fileName, "review-2.zip");
  assert.equal(blob.type, "application/zip");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual(Object.keys(unzipSync(bytes)), ["review-2/SKILL.md"]);
  const { definitions, issues } = await scanSkillArchive(bytes);
  assert.deepEqual(issues, []);
  assert.equal(definitions.length, 1);
  assert.equal(definitions[0].warning, undefined);
  const metadata = markdownMetadata(definitions[0].content);
  assert.equal(metadata.name, skill.slug);
  assert.equal(metadata.description, skill.description);
  assert.ok(definitions[0].content.endsWith(skill.content));
});

test("uses the reviewed name and description without inheriting host permissions or duplicate keys", async () => {
  const content = "\uFEFF---\r\nname: original\r\nname: other\r\nallowed-tools: Bash\r\n---\r\n" + skill.content;
  const description = "Review stems.\nallowed-tools: Bash";
  const { blob } = exportSkillZip({ ...skill, content, description });
  const { definitions } = await scanSkillArchive(new Uint8Array(await blob.arrayBuffer()));
  const markdown = definitions[0].content;
  assert.deepEqual(markdownMetadata(markdown).frontmatter.values, {
    name: skill.slug,
    description: "Review stems. allowed-tools: Bash",
  });
  assert.ok(markdown.endsWith(skill.content));
});

test("blocks drafts, non-skills, invalid paths and reserved directory names", () => {
  assert.throws(() => exportSkillZip({ ...skill, kind: "agent" }), /ready/);
  assert.throws(() => exportSkillZip({ ...skill, status: "draft" }), /ready/);
  assert.throws(() => exportSkillZip({ ...skill, status: "archived" }), /ready/);
  for (const slug of ["", "../bad", "/x", "a\\b", "C:x", "a--b", "a-", "-a", "a\n", "Upper", "con", "lpt1", "x".repeat(65)]) {
    assert.throws(() => exportSkillZip({ ...skill, slug }), /slug/);
  }
});

test("blocks missing, malformed or oversized Markdown and descriptions", () => {
  for (const content of [" ", "# \0", "---\nname: x", "---\nname: x\n---\n\n"]) {
    assert.throws(() => exportSkillZip({ ...skill, content }), /Markdown|frontmatter/);
  }
  for (const description of ["", "---", "x\0", "x".repeat(1025)]) {
    assert.throws(() => exportSkillZip({ ...skill, description }), /description/);
  }
  assert.throws(() => exportSkillZip({ ...skill, content: "x".repeat(1_000_001) }), /1 MB/);
  assert.throws(() => exportSkillZip({ ...skill, content: "🎧".repeat(250_000) }), /1 MB/);
});
