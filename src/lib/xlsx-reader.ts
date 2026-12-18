// Minimal XLSX text extractor (ZIP + XML) replacing xlsx@0.18.5.
import { parseZipDirectory, readZipFile, type ZipLimits } from "@/lib/zip";
import type { ZipEntry } from "@/lib/zip";

function decodeXml(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const siRe = /<si[\s>][\s\S]*?<\/si>|<si\/>/g;
  let m: RegExpExecArray | null;
  while ((m = siRe.exec(xml))) {
    const chunks = m[0].match(/<t[^>]*>[\s\S]*?<\/t>/g) || [];
    out.push(decodeXml(chunks.map((c) => c.replace(/<[^>]+>/g, "")).join("")));
  }
  return out;
}

function colIndex(ref: string): number {
  const letters = (ref.match(/^[A-Z]+/i)?.[0] || "A").toUpperCase();
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return Math.max(0, n - 1);
}

function parseSheet(xml: string, shared: string[]): string {
  const rows: string[] = [];
  const rowRe = /<row[\s>][\s\S]*?<\/row>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(xml))) {
    const cells: string[] = [];
    const cellRe = /<c([^>]*)>([\s\S]*?)<\/c>|<c([^>]*)\/>/g;
    let cm: RegExpExecArray | null;
    while ((cm = cellRe.exec(rm[0]))) {
      const attrs = cm[1] || cm[3] || "";
      const inner = cm[2] || "";
      const ref = attrs.match(/\br="([A-Z]+\d+)"/i)?.[1] || "";
      const t = attrs.match(/\bt="([^"]+)"/)?.[1] || "";
      let value = "";
      if (t === "inlineStr") {
        const parts = inner.match(/<t[^>]*>[\s\S]*?<\/t>/g) || [];
        value = decodeXml(parts.map((p) => p.replace(/<[^>]+>/g, "")).join(""));
      } else {
        const v = inner.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? "";
        if (t === "s") value = shared[Number(v)] ?? "";
        else if (t === "b") value = v === "1" ? "TRUE" : "FALSE";
        else value = decodeXml(v);
      }
      if (value !== "") {
        const idx = colIndex(ref);
        while (cells.length < idx) cells.push("");
        cells[idx] = value;
      }
    }
    if (cells.some((c) => c !== "")) rows.push(cells.map((c) => c.replace(/[\t\r\n]+/g, " ").replace(/"/g, '""')).map((c) => `"${c}"`).join(","));
  }
  return rows.join("\n");
}

export function extractXlsx(buffer: Buffer, limits?: Partial<ZipLimits>): string {
  const parsed = parseZipDirectory(buffer, limits);
  const names = new Set(parsed.entries.map((e: ZipEntry) => e.name));
  if (!names.has("xl/workbook.xml")) throw new Error("FILE_TYPE_MISMATCH");
  const workbook = readZipFile(buffer, parsed, "xl/workbook.xml")?.toString("utf8") || "";
  const sharedXml = readZipFile(buffer, parsed, "xl/sharedStrings.xml")?.toString("utf8") || "";
  const shared = sharedXml ? parseSharedStrings(sharedXml) : [];
  const relsXml = readZipFile(buffer, parsed, "xl/_rels/workbook.xml.rels")?.toString("utf8") || "";
  const relMap = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    relMap.set(m[1], m[2]);
  }
  const sheets: { name: string; target: string }[] = [];
  for (const m of workbook.matchAll(/<sheet[^>]*name="([^"]*)"[^>]*r:id="([^"]+)"/g)) {
    const target = relMap.get(m[2]) || "";
    if (target) sheets.push({ name: decodeXml(m[1]), target: target.startsWith("xl/") || target.startsWith("/") ? target.replace(/^\//, "") : `xl/${target}` });
  }
  if (!sheets.length) {
    // fallback: enumerate worksheets
    for (const e of parsed.entries.filter((x) => /^xl\/worksheets\/sheet\d+\.xml$/.test(x.name)).slice(0, 20)) {
      sheets.push({ name: e.name.replace(/^.*\//, "").replace(/\.xml$/, ""), target: e.name });
    }
  }
  const parts: string[] = [];
  for (const sheet of sheets.slice(0, 20)) {
    const xml = readZipFile(buffer, parsed, sheet.target)?.toString("utf8");
    if (!xml) continue;
    const csv = parseSheet(xml, shared);
    if (csv.trim()) parts.push(`# ${sheet.name}\n${csv}`);
  }
  return parts.join("\n\n");
}
