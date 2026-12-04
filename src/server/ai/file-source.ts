import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ActiveProtocol, ProtocolSource } from "./protocol";

type ManifestEntry = { version: string; content_sha256: string; status: string };
type Manifest = Record<string, ManifestEntry[]>;

/**
 * Development/demo ProtocolSource backed by protocols/manifest.json and git-ignored text files.
 * Production uses the database (protocol_versions) + secret store; this exists so the loader,
 * hash check and generation pipeline can be exercised locally with the real approved text.
 *
 * `allowInactive` lets local tooling load an approved or draft protocol that is not active yet. It is never
 * true in production code paths.
 */
export function fileProtocolSource(opts: { dir: string; allowInactive?: boolean; killSwitch?: boolean }): ProtocolSource {
  const manifestPath = path.join(opts.dir, "manifest.json");
  return {
    async active(name): Promise<ActiveProtocol | null> {
      const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Manifest;
      const ok = (e: ManifestEntry) => e.status === "active" || (opts.allowInactive && (e.status === "approved" || e.status === "draft"));
      const entry = (manifest[name] ?? []).filter(ok).at(-1);
      return entry ? { name, version: entry.version, contentSha256: entry.content_sha256 } : null;
    },
    async fetchContent(name, version) {
      try {
        return await readFile(path.join(opts.dir, `${name}-${version}.txt`), "utf8");
      } catch {
        return null;
      }
    },
    async killSwitchOn() {
      return opts.killSwitch ?? false;
    },
  };
}
