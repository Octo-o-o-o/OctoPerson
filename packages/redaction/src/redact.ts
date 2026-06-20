import { createHash } from "node:crypto";

export interface RedactionHit {
  type: string;
  valueHash: string;
}

export interface RedactionResult {
  text: string;
  hits: RedactionHit[];
  sensitivity: "low" | "medium" | "high" | "secret";
}

const patterns: Array<{
  type: string;
  regex: RegExp;
  sensitivity: RedactionResult["sensitivity"];
}> = [
  {
    type: "openai_key",
    regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g,
    sensitivity: "secret",
  },
  {
    type: "anthropic_key",
    regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
    sensitivity: "secret",
  },
  {
    type: "github_token",
    regex: /\b(?:ghp|github_pat)_[A-Za-z0-9_]{20,}\b/g,
    sensitivity: "secret",
  },
  {
    type: "aws_key",
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
    sensitivity: "secret",
  },
  {
    type: "jwt",
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    sensitivity: "secret",
  },
  {
    type: "bearer_token",
    regex: /\bBearer\s+[A-Za-z0-9\-_.~+/]{20,}\b/g,
    sensitivity: "secret",
  },
  {
    type: "db_uri",
    regex:
      /\b(?:postgres|postgresql|mysql|mongodb|redis):\/\/[^\s"'`)>\]},]+/gi,
    sensitivity: "secret",
  },
  {
    type: "ssh_private_key",
    regex:
      /-----BEGIN (?:RSA|EC|OPENSSH) PRIVATE KEY-----[\s\S]*?-----END (?:RSA|EC|OPENSSH) PRIVATE KEY-----/g,
    sensitivity: "secret",
  },
  {
    type: "email",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    sensitivity: "medium",
  },
  { type: "cn_phone", regex: /\b1[3-9]\d{9}\b/g, sensitivity: "medium" },
];

const sensitivityRank: Record<RedactionResult["sensitivity"], number> = {
  low: 0,
  medium: 1,
  high: 2,
  secret: 3,
};

// Secret-class patterns reused by the export-side leakage scanner (deepScan)
// so ingest-time redaction and export-time detection share one source of truth.
const secretPatterns = patterns.filter(
  (pattern) => pattern.sensitivity === "secret",
);

export function detectSecretLeak(value: string): string | null {
  for (const pattern of secretPatterns) {
    const probe = new RegExp(
      pattern.regex.source,
      pattern.regex.flags.replace("g", ""),
    );
    if (probe.test(value)) return pattern.type;
  }
  return null;
}

export function redactText(input: unknown): RedactionResult {
  let text = stringifyContent(input);
  const hits: RedactionHit[] = [];
  let sensitivity: RedactionResult["sensitivity"] = "low";
  for (const pattern of patterns) {
    text = text.replace(pattern.regex, (match) => {
      hits.push({ type: pattern.type, valueHash: sha256(match) });
      if (sensitivityRank[pattern.sensitivity] > sensitivityRank[sensitivity])
        sensitivity = pattern.sensitivity;
      return `<REDACTED:${pattern.type}>`;
    });
  }
  text = text.replace(/\b[A-Za-z0-9+/=_-]{48,}\b/g, (match) => {
    if (looksHighEntropy(match)) {
      hits.push({ type: "high_entropy_token", valueHash: sha256(match) });
      if (sensitivityRank.high > sensitivityRank[sensitivity])
        sensitivity = "high";
      return "<REDACTED:high_entropy_token>";
    }
    return match;
  });
  return { text, hits, sensitivity };
}

export function hashPath(filePath: string): string {
  return sha256(filePath);
}

export function redactPath(filePath: string): string {
  const parts = filePath.split("/").filter(Boolean);
  const tail = parts.slice(-2).join("/");
  return tail ? `~/<PATH>/${tail}` : "~/<PATH>";
}

export function isExcludedSourcePath(filePath: string): boolean {
  return /(^|\/)(\.env|credentials|auth\.json|secrets\.json|id_rsa|\.credentials\.json)(\/|$)|\.(pem|key)$/i.test(
    filePath,
  );
}

function stringifyContent(input: unknown): string {
  if (input === null || input === undefined) return "";
  if (typeof input === "string") return input;
  try {
    return JSON.stringify(input);
  } catch {
    return String(input);
  }
}

function looksHighEntropy(value: string): boolean {
  const unique = new Set(value).size;
  return unique >= 16 && unique / value.length > 0.25;
}

function sha256(value: string): string {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}
