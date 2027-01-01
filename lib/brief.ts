import { slugify, type Artifact } from "./types.ts";

// The fragment is untrusted text, never an invocation, navigation or network request.
export function briefDraft(hash: string, taken: string[]): Artifact {
  const fields = new URLSearchParams(hash.slice(1, 5001));
  const read = (key: string, max: number) => (fields.get(key) || "")
    .replace(/\s+/g, " ").trim().slice(0, max);
  const title = read("title", 100) || "Review a standards recommendation";
  const action = read("brief", 600) || "Describe the change and the problem it solves.";
  const check = read("check", 400) || "Define a reproducible pass condition and a failure case.";
  let source = "Add a dated primary source before approval.";
  try {
    const url = new URL(read("source", 1000));
    if (url.protocol === "https:" && !url.username && !url.password) source = url.href;
  } catch { /* Manual drafts do not need a link to start. */ }
  const base = slugify(title).slice(0, 52).replace(/-+$/, "") || "standards-review";
  let slug = base;
  for (let i = 2; taken.includes(slug); i++) slug = base + "-" + i;
  const description = "Use when assessing this proposed workflow change: " + action;
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), title, slug, kind: "skill", category: "Standards",
    exportPath: "", description, tags: ["brief", "standards"], status: "draft",
    source: "imported", version: "0.1.0", favorite: false, featured: false,
    targets: ["ChatGPT", "Codex", "Agent Skills", "Claude Code"],
    createdAt: now, updatedAt: now,
    content: [
      "---", "name: " + slug, "description: " + JSON.stringify(description), "---", "",
      "# " + title, "", "## Evidence to verify", source, "",
      "## Proposed change", action, "",
      "## Procedure", "1. Check the cited evidence and current repository rules.",
      "2. Identify affected files and show a minimal, reversible change.",
      "3. Wait for approval before making changes. Report what was tested.", "",
      "## Acceptance test", check, "",
    ].join("\n"),
  };
}

export function handoff(artifact: Artifact, task: string) {
  if (artifact.status !== "ready" || !task.trim()) {
    throw new Error("Choose a reviewed artifact and describe a task first.");
  }
  return [
    "Task: " + task.trim(),
    "Use the following workflow within your available tools and existing permissions.",
    "Ask before writes, purchases or external communication. Report checks and limitations.",
    "", artifact.title + " · v" + artifact.version, artifact.content,
  ].join("\n");
}
