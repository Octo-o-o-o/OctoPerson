import * as fsp from "node:fs/promises";

export interface JsonlLine {
  raw: string;
  lineNumber: number;
  byteOffset: number;
}

export async function* readJsonlFile(
  filePath: string,
): AsyncIterable<JsonlLine> {
  const content = await fsp.readFile(filePath, "utf8");
  let byteOffset = 0;
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index] ?? "";
    if (!raw.trim()) {
      byteOffset += Buffer.byteLength(raw) + 1;
      continue;
    }
    yield { raw, lineNumber: index + 1, byteOffset };
    byteOffset += Buffer.byteLength(raw) + 1;
  }
}

export function parseJsonlLine(
  line: JsonlLine,
): { ok: true; value: unknown } | { ok: false; warning: string } {
  try {
    return { ok: true, value: JSON.parse(line.raw) };
  } catch (error) {
    return { ok: false, warning: `line ${line.lineNumber}: ${String(error)}` };
  }
}
