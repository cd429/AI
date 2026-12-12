// Secret redaction. Applied to every excerpt the engine stores or displays.
// The goal is defence in depth: the engine already excludes real env and key
// files, but source files can still contain hard-coded credentials.

const PATTERNS: { name: string; re: RegExp }[] = [
  { name: "private_key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g },
  { name: "stripe_key", re: /\b(sk|rk|pk)_(live|test)_[A-Za-z0-9]{8,}\b/g },
  { name: "stripe_webhook", re: /\bwhsec_[A-Za-z0-9]{8,}\b/g },
  { name: "github_token", re: /\b(ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{16,}\b/g },
  { name: "aws_access_key", re: /\b(AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { name: "openai_key", re: /\bsk-(proj-|ant-|or-v1-)?[A-Za-z0-9_-]{20,}\b/g },
  { name: "google_api_key", re: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { name: "slack_token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: "resend_key", re: /\bre_[A-Za-z0-9]{16,}\b/g },
  { name: "jwt", re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { name: "url_credentials", re: /\b([a-z][a-z0-9+.-]*:\/\/)([^\s:@/]+):([^\s@/]+)@/gi },
];

// KEY=value / KEY: "value" where the key name looks secret.
const ASSIGNMENT =
  /\b([A-Z0-9_]*(SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|PRIVATE_KEY|ACCESS_KEY|CLIENT_SECRET|DATABASE_URL|CONNECTION_STRING|DSN)[A-Z0-9_]*)(\s*[:=]\s*)(["']?)(?!process\.env|import\.meta|env\(|\d+\b)([^\s"'`;,)]{4,})\4/g;

export function redact(input: string): string {
  let out = input;
  for (const { name, re } of PATTERNS) {
    if (name === "url_credentials") {
      out = out.replace(re, (_m, scheme: string, user: string) => `${scheme}${user}:[REDACTED]@`);
    } else {
      out = out.replace(re, `[REDACTED:${name}]`);
    }
  }
  out = out.replace(ASSIGNMENT, (_m, key: string, _k2, sep: string, quote: string, value: string) => {
    if (/^\[REDACTED/.test(value) || /^(process\.env|import\.meta|env\(|\$\{)/.test(value)) {
      return `${key}${sep}${quote}${value}${quote}`;
    }
    return `${key}${sep}${quote}[REDACTED]${quote}`;
  });
  return out;
}

/** True when the text appears to contain a credential. */
export function containsSecret(input: string): boolean {
  return redact(input) !== input;
}

/** Trim and redact an excerpt for storage. */
export function excerpt(text: string, max = 200): string {
  // Redact before clipping so a credential cut in half is still caught.
  const oneLine = redact(text).replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
}
