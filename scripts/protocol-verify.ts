// Verifies the local protocol text matches the hash recorded in protocols/manifest.json.
// Usage: npx tsx scripts/protocol-verify.ts   (or: npm run protocol:verify)
import path from "node:path";
import { fileProtocolSource } from "../src/server/ai/file-source";
import { loadProtocol } from "../src/server/ai/protocol";

const dir = path.join(import.meta.dirname, "..", "protocols");
loadProtocol(fileProtocolSource({ dir, allowInactive: true }))
  .then((p) => console.log(`ai_disputer@${p.version}: hash OK (${p.text.length} chars)`))
  .catch((e) => { console.error(String(e)); process.exit(1); });
