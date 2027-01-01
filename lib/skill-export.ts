import { zipSync } from "fflate";
import { IMPORT_LIMITS } from "./skill-import.ts";
import type { Artifact } from "./types.ts";

type SkillInput = Pick<Artifact, "kind" | "status" | "slug" | "description" | "content">;

function markdownBody(content: string) {
  const text = content.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
  const lines = text.split("\n");
  if (lines[0].trim() !== "---") return text;
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (end < 0) throw new Error("Close the skill frontmatter before exporting.");
  return lines.slice(end + 1).join("\n");
}

/** A single reviewed definition. No user-supplied paths, sidecars, or host-specific permissions. */
function portableDefinition({ kind, status, slug, description, content }: SkillInput) {
  if (kind !== "skill" || status !== "ready") {
    throw new Error("Review this skill and mark it ready before exporting a portable ZIP.");
  }
  if (slug.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
    || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(slug)) {
    throw new Error("Use a portable slug: 1–64 lowercase letters, digits and single hyphens, not a reserved device name.");
  }
  const summary = description.trim().replace(/\s+/g, " ");
  if (!summary || summary === "---" || summary.length > 1024 || /[\u0000-\u001f\u007f-\u009f]/.test(summary)) {
    throw new Error("Provide a plain-text skill description of 1–1,024 characters.");
  }
  if (content.length > IMPORT_LIMITS.markdownBytes) throw new Error("Skills must fit in 1 MB.");
  const body = markdownBody(content);
  if (!body.trim() || body.includes("\0")) throw new Error("Provide a non-empty Markdown procedure.");

  // Rebuild the header from the editor fields. A folded scalar keeps colons, quotes
  // and hashes in descriptions as data, including after re-import into the vault.
  const markdown = `---\nname: "${slug}"\ndescription: >\n  ${summary}\n---\n${body}`;
  const bytes = new TextEncoder().encode(markdown);
  if (bytes.byteLength > IMPORT_LIMITS.markdownBytes) throw new Error("Skills must fit in 1 MB including metadata.");

  return bytes;
}

// Store without compression to respect the importer's expansion-ratio guard.
export function portableBank(skills: SkillInput[]) {
  if (!skills.length || skills.length > IMPORT_LIMITS.definitions) {
    throw new Error("Select 1–100 reviewed skills per portable bank.");
  }
  const files: Record<string, Uint8Array> = {};
  let size = 0;
  for (const skill of skills) {
    const bytes = portableDefinition(skill);
    const path = skill.slug + "/SKILL.md";
    if (files[path]) throw new Error("Duplicate portable skill path: " + path);
    size += bytes.length;
    if (size > IMPORT_LIMITS.archiveBytes) throw new Error("Use a smaller bank (10 MB limit).");
    files[path] = bytes;
  }
  const archive = zipSync(files, { level: 0 });
  if (archive.length > IMPORT_LIMITS.archiveBytes) throw new Error("Use a smaller bank (10 MB limit).");
  return archive;
}

export function exportSkillZip(skill: SkillInput) {
  const archive = portableBank([skill]);
  return {
    fileName: `${skill.slug}.zip`,
    blob: new Blob([new Uint8Array(archive)], { type: "application/zip" }),
  };
}
