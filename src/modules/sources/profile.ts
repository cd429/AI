import type { SourceManifest } from "./types";

/** Administrative profile of a provider for the Data Sources page. Derived from the manifest; never claims a connection that does not exist. */
export function providerProfile(m: SourceManifest, env: Record<string, string | undefined>) {
  const integration =
    m.integration ??
    (m.tier === "fixture" ? "fixture" : m.category === "community" ? "community" : m.category === "news" ? "publisher" : m.access === "licensed" ? "commercial-licensed" : ["government", "hazard", "weather", "advisory", "health", "cyber", "space-weather", "court"].includes(m.category) ? "government-open-data" : "official-rest");
  const credsConfigured = m.credentialNames.length === 0 || m.credentialNames.every((n) => !!env[n]);
  const auth =
    m.tier === "fixture"
      ? "None (local training data)"
      : m.credentialNames.length
        ? `${m.access === "licensed" ? "Contract credentials" : "API key"}: ${m.credentialNames.join(", ")} — ${credsConfigured ? "configured (server-side)" : "not configured"}`
        : m.access === "open"
          ? "None required (documented public API)"
          : m.access === "approval"
            ? "Provider approval required"
            : m.access === "licensed"
              ? "Contract credentials required"
              : "Not available";
  const cost =
    m.costPerSearch ??
    (m.tier === "fixture" ? "None" : m.access === "open" || m.access === "free-key" ? "No charge" : m.access === "licensed" ? "Per contract — not connected, no charges incurred" : "—");
  const queryable = m.runnable && credsConfigured;
  return {
    integration,
    auth,
    credentialsConfigured: credsConfigured,
    licensing: m.rights.attribution ? `${m.rights.attribution}. ${m.rights.basis}` : m.rights.basis,
    permittedPurposes: m.approvedUse,
    usageLimits: m.rateLimit,
    cost,
    connectable: queryable,
  };
}
