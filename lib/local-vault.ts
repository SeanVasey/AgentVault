import { IMPORT_LIMITS, normalizeArchivePath } from "./skill-import.ts";
import { artifactKinds, slugify, type Artifact } from "./types.ts";

const storeName = "artifacts";

function failure(error: string, status = 400) {
  return Response.json({ error }, { status });
}

function openVault(seed: Artifact[]) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("agent-vault-local", 1);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Close other Agent Vault tabs and retry."));
    };
    request.onupgradeneeded = (event) => {
      if (event.oldVersion !== 0) return;
      const store = request.result.createObjectStore(storeName, { keyPath: "id" });
      store.createIndex("slug", "slug", { unique: true });
      // Creation and seeding are atomic. A deliberately emptied vault stays empty.
      for (const record of seed) store.add(record);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) return db.close();
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function strings(value: unknown, limit: number) {
  return Array.isArray(value) && value.length <= limit && value.every((item) => typeof item === "string");
}

function validate(record: Artifact) {
  if (typeof record.title !== "string" || !record.title.trim()) return "Enter a title.";
  if (typeof record.slug !== "string" || !slugify(record.slug || record.title)) return "Enter a valid slug.";
  if (typeof record.content !== "string" || !record.content.trim()) return "Markdown is required.";
  if (new TextEncoder().encode(record.content).length > IMPORT_LIMITS.markdownBytes) return "Markdown exceeds 1 MB.";
  if (!artifactKinds.includes(record.kind) || !["draft", "ready", "archived"].includes(record.status)
    || !["created", "built-in", "imported"].includes(record.source)) return "Invalid kind, status or source.";
  if (typeof record.category !== "string" || typeof record.description !== "string"
    || typeof record.favorite !== "boolean" || typeof record.featured !== "boolean"
    || !strings(record.tags, 50) || !strings(record.targets, 20)) return "Invalid artifact metadata.";
  if (typeof record.version !== "string" || !/^\d+\.\d+\.\d+$/.test(record.version)) return "Invalid semantic version.";
  if (typeof record.exportPath !== "string" || (record.exportPath && !normalizeArchivePath(record.exportPath.trim()))) {
    return "Use a safe relative export path.";
  }
}

function transact(db: IDBDatabase, method: string, input: Artifact) {
  return new Promise<Response>((resolve, reject) => {
    const tx = db.transaction(storeName, method === "GET" ? "readonly" : "readwrite");
    const store = tx.objectStore(storeName);
    let response: Response;
    // A successful request alone does not mean a write has committed.
    tx.oncomplete = () => resolve(response);
    tx.onabort = () => reject(tx.error);
    if (method === "GET") {
      const read = store.getAll();
      read.onsuccess = () => { response = Response.json({ artifacts: read.result }); };
      return;
    }
    const read = store.get(input.id);
    read.onsuccess = () => {
      const current: Artifact | undefined = read.result;
      if (method === "POST" && current) {
        response = failure("That artifact already exists.", 409);
      } else if (method !== "POST" && !current) {
        response = failure("Artifact not found.", 404);
      } else if (method === "DELETE") {
        store.delete(input.id);
        response = Response.json({ ok: true });
      } else if (method === "PATCH" && current) {
        const artifact = { ...current, favorite: input.favorite };
        store.put(artifact);
        response = Response.json({ artifact });
      } else if (current && current.version !== input.version) {
        response = failure("This artifact changed in another tab. Reload before editing.", 409);
      } else {
        const now = new Date().toISOString();
        const artifact: Artifact = {
          ...input,
          title: input.title.trim(),
          slug: slugify(input.slug || input.title).replace(/-$/, ""),
          exportPath: input.exportPath.trim(),
          createdAt: current?.createdAt ?? now,
          updatedAt: now,
          version: current ? current.version.replace(/\d+$/, (patch) => String(Number(patch) + 1)) : input.version,
        };
        store.put(artifact);
        response = Response.json({ artifact }, { status: current ? 200 : 201 });
      }
    };
  });
}

/** Same request/response shapes as /api/artifacts, with no network fallback. */
export async function localVault(seed: Artifact[], options: RequestInit = {}): Promise<Response> {
  const method = (options.method ?? "GET").toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)) return failure("Unsupported method.", 405);
  let input: Artifact;
  try {
    input = method === "GET" ? {} : JSON.parse(String(options.body));
    if (!input || typeof input !== "object" || Array.isArray(input)) return failure("Expected an artifact.");
    if (method === "POST" && !input.id) input.id = crypto.randomUUID();
    if (method !== "GET" && (typeof input.id !== "string" || !input.id.trim())) return failure("Missing artifact ID.");
    if (method === "PATCH" && typeof input.favorite !== "boolean") return failure("Expected a favorite state.");
    if (method === "POST" || method === "PUT") {
      const message = validate(input);
      if (message) return failure(message);
    }
  } catch {
    return failure("Invalid artifact data.");
  }
  let db: IDBDatabase | undefined;
  try {
    db = await openVault(seed);
    return await transact(db, method, input);
  } catch (error) {
    if (error instanceof DOMException && error.name === "ConstraintError") return failure("That slug is already taken.", 409);
    if (error instanceof DOMException && error.name === "QuotaExceededError") return failure("Device storage is full.", 507);
    return failure("Local vault unavailable. Check browser storage and close other vault tabs.", 503);
  } finally {
    db?.close();
  }
}
