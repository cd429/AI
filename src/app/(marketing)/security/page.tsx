import type { Metadata } from "next";
import Link from "next/link";
import { brand } from "@/config/brand";
import { PageIntro, Prose } from "@/components/marketing/prose";

export const metadata: Metadata = { title: "Security", description: `How ${brand.name} handles your repository and data.` };

const BODY = `## How an upload is handled

1. The ZIP is read in memory with strict limits on size, number of files, decompressed size and time. Archives that look like zip bombs are rejected.
2. Entry names are validated. Absolute paths, \`..\` traversal, control characters and symbolic links are refused or skipped.
3. Real environment files (\`.env\`, \`.env.local\`, …), private keys, credential files and similar are **skipped without being read**. Their presence is recorded as a finding so you know they were in the archive.
4. Text files are scanned by deterministic rules. Nothing is installed, built or executed.
5. Before storage, any value that looks like a secret (API keys, tokens, private keys, connection strings with passwords) is redacted.
6. Only the structured result (the blueprint) is stored. The archive itself is discarded.

## How your data is protected

- Every request runs inside a database transaction scoped to your user, and Postgres row-level security restricts each query to organizations you belong to. Permission checks also run in application code.
- Passwords are hashed with scrypt. Session tokens are random and only a SHA-256 hash is stored.
- Sign-in, registration, uploads and exports are rate limited.
- Pages are served with a strict Content Security Policy, HSTS and other security headers. State-changing requests are checked for same-origin.
- Security-relevant actions are written to an audit log that owners and admins can review.

## What we don't do

- We don't send your code to AI providers.
- We don't collect or store your environment variable values.
- We don't claim compliance certifications. ${brand.name} has **not** been audited against SOC 2, ISO 27001 or similar standards.

## Known limitations

This is a pre-launch prototype. The risk register is an operational checklist, **not** a vulnerability scanner or penetration test. Redaction is pattern-based and may miss unusual secret formats, so please don't upload repositories that contain real secrets in source files.

## Reporting a vulnerability

Please email [${brand.securityEmail}](mailto:${brand.securityEmail}). See our [responsible disclosure policy](/legal/responsible-disclosure).`;

export default function SecurityPage() {
  return (
    <>
      <PageIntro eyebrow="Security" title="Built so you can trust it with your code">A plain-language explanation of what happens to your repository and your data.</PageIntro>
      <div className="mx-auto max-w-2xl px-4 pb-20 sm:px-6">
        <Prose markdown={BODY} />
        <p className="mt-8 text-sm text-fg-3">More detail: <Link href="/legal/security-overview" className="text-accent hover:underline">security overview (draft)</Link> · <Link href="/legal/data-retention" className="text-accent hover:underline">data retention (draft)</Link></p>
      </div>
    </>
  );
}
