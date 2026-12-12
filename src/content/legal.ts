// DRAFT legal documents. Not reviewed by a lawyer. Placeholders in [brackets]
// must be completed by the founder before commercial launch.
import { brand } from "@/config/brand";

export interface LegalDoc { slug: string; title: string; body: string }

const ENTITY = "[Company legal name, registered address]";

export const LEGAL: LegalDoc[] = [
  { slug: "privacy", title: "Privacy Policy", body: `**Who we are.** ${brand.name} is operated by ${ENTITY}. Contact: ${brand.supportEmail}.

## What we collect
- **Account data:** name, email address, password hash, organization memberships and roles.
- **Repository analysis data:** the structured blueprint generated from uploaded archives: technology names, file paths, dependency names and versions, environment variable *names*, database table and column names, route paths and short redacted excerpts used as evidence. Uploaded archives are processed in memory and not retained.
- **Information you enter:** application details, ownership and recovery notes, review notes.
- **Usage and security data:** session records (IP address, user agent), audit log entries, rate-limit counters.
- **Billing data:** handled by Stripe. We store Stripe customer and subscription identifiers, not card details.
- **Support messages** you send through the contact form.

## What we don't collect
Values of environment variables, credentials, private keys or customer data from your application. Sensitive files are skipped without being read.

## How we use data
To provide and secure the service, process payments, respond to support requests and comply with law. We do not sell personal data. We do not send your code or analysis to AI providers.

## Sharing
With subprocessors listed on the [Subprocessors](/legal/subprocessors) page, and where required by law.

## Retention
See [Data Retention](/legal/data-retention).

## Your rights
You can export your data and delete your account from Settings. Depending on where you live (e.g. GDPR, UK GDPR, CCPA) you may have further rights; contact ${brand.supportEmail}.

## Changes
We'll notify registered users of material changes.

_Last updated: [date]._` },
  { slug: "terms", title: "Terms of Service", body: `These terms govern use of ${brand.name}, provided by ${ENTITY}.

## Accounts
You must provide accurate information and keep your password secure. You're responsible for activity in your account and organizations you administer.

## Your content
You keep all rights to your code and data. You grant us a limited licence to process uploaded archives and store the resulting analysis solely to provide the service. You confirm you have the right to upload the repositories you submit.

## Acceptable use
You agree to the [Acceptable Use Policy](/legal/acceptable-use).

## Plans and billing
Paid plans are billed monthly in advance through Stripe and renew automatically until cancelled. Fees are non-refundable except where required by law. We may change prices with [30] days' notice.

## No professional advice
Findings, risk ratings, recovery packages and cost estimates are informational. They are not security audits, legal, financial or compliance advice, and do not guarantee that an application is secure or recoverable.

## Availability
The service is provided "as is" during the pre-launch period without uptime commitments.

## Liability
To the extent permitted by law, our aggregate liability is limited to the fees you paid in the [12] months before the claim. [Jurisdiction-specific terms to be added by counsel.]

## Termination
You can stop using the service and delete your account at any time. We may suspend accounts that breach these terms.

## Governing law
[To be determined.]

_Last updated: [date]._` },
  { slug: "acceptable-use", title: "Acceptable Use Policy", body: `You may not use ${brand.name} to:

- Upload code you don't have the right to share.
- Upload archives designed to attack or overload the service (e.g. zip bombs, malformed archives).
- Attempt to access other organizations' data, bypass rate limits or probe the service for vulnerabilities outside our [responsible disclosure policy](/legal/responsible-disclosure).
- Upload malware, or content that is unlawful.
- Resell or provide the service to third parties except as allowed by your plan (e.g. Agency).

We may suspend accounts that violate this policy.` },
  { slug: "security-overview", title: "Security Overview", body: `This overview describes the security controls of the current prototype. It is not a certification.

- **Upload handling:** size, entry-count, decompression-ratio and time limits; path-traversal and symlink protection; sensitive files skipped unread; no code execution; pattern-based secret redaction before storage; archives discarded after analysis.
- **Tenant isolation:** per-request database transactions bound to the user; Postgres row-level security on all tenant tables; server-side role checks.
- **Authentication:** scrypt password hashing; random session tokens stored as SHA-256 hashes; HttpOnly, SameSite cookies; rate-limited sign-in; email verification; password reset tokens that expire after one hour.
- **Web security:** nonce-based Content Security Policy, HSTS, frame denial, same-origin checks on state-changing endpoints.
- **Payments:** card data handled exclusively by Stripe; webhook signatures verified; idempotent processing.
- **Audit:** security-relevant actions logged.

**Not yet in place:** independent penetration test, SOC 2 / ISO 27001, multi-factor authentication, malware scanning of uploads, encryption of individual database fields beyond the provider's encryption at rest.` },
  { slug: "data-retention", title: "Data Retention", body: `| Data | Retention |
| --- | --- |
| Uploaded ZIP archives | Not stored; processed in memory and discarded |
| Snapshots (blueprints) | Until deleted, within your plan's snapshot limit (oldest removed first) |
| Changes, risks, reviews, ownership | Until the application is deleted |
| Exports | Generated on demand; only an export record (type, time, user) is kept |
| Sessions | 30 days, or until sign-out |
| Audit logs | [Duration to be decided, e.g. 1 year] |
| Rate-limit counters | Short-lived |
| Support messages | [Duration to be decided] |
| Deleted accounts | Removed immediately from the live database; database backups held by our provider expire per their schedule [e.g. 7 days] |` },
  { slug: "subprocessors", title: "Subprocessors", body: `Planned subprocessors for the production service (to be confirmed at launch):

| Provider | Purpose | Data |
| --- | --- | --- |
| Vercel | Application hosting | All request data in transit |
| Supabase | Managed Postgres database | Account and analysis data |
| Stripe | Payments | Billing contact, payment details |
| Resend | Transactional email | Email address, email content |

No AI providers receive your code or analysis.` },
  { slug: "responsible-disclosure", title: "Responsible Disclosure Policy", body: `We welcome reports from security researchers.

**Report to:** ${brand.securityEmail}. Include steps to reproduce and the impact.

**Please:** only test against your own account and data; don't access other users' data, degrade the service or use automated scanning at high volume; give us reasonable time to fix before public disclosure.

**We will:** acknowledge your report within [3 business days], keep you updated, and not pursue legal action for good-faith research that follows this policy.

There is currently no paid bug bounty.` },
];

export const getLegal = (slug: string) => LEGAL.find((l) => l.slug === slug);
