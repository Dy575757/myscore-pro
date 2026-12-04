import { unzipSync, strFromU8 } from "fflate";
import type { OfficialSourceFetcher } from "./verify";

const USC = "https://uscode.house.gov";
const ECFR = "https://www.ecfr.gov";

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { headers: { "accept-encoding": "gzip, deflate, br", "user-agent": "statute-verifier" } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

/** Live fetcher for the two official sources V2.3 §10 names. Network access to both hosts is required. */
export const liveOfficialSources: OfficialSourceFetcher = {
  async uscTitle(title) {
    const page = await (await get(`${USC}/download.html`)).text();
    const t = String(title).padStart(2, "0");
    const m = new RegExp(`download/releasepoints/us/pl/(\\d+)/(\\d+)/xml_usc${t}@[\\w-]+\\.zip`).exec(page);
    if (!m) throw new Error(`no release point link for title ${title}`);
    const url = `${USC}/${m[0]}`;
    const files = unzipSync(new Uint8Array(await (await get(url)).arrayBuffer()));
    const name = Object.keys(files).find((f) => f.endsWith(`usc${t}.xml`));
    if (!name) throw new Error(`usc${t}.xml missing from ${url}`);
    return { xml: strFromU8(files[name]!), url, releasePoint: `${m[1]}-${m[2]}` };
  },
  async cfrSection(title, part, section) {
    const titles = (await (await get(`${ECFR}/api/versioner/v1/titles.json`)).json()) as { titles: { number: number; up_to_date_as_of: string }[] };
    const asOf = titles.titles.find((x) => x.number === title)?.up_to_date_as_of;
    if (!asOf) throw new Error(`eCFR title ${title} not listed`);
    const url = `${ECFR}/api/versioner/v1/full/${asOf}/title-${title}.xml?part=${part}&section=${section}`;
    return { xml: await (await get(url)).text(), url, asOf };
  },
};
