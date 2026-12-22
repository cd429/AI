/** Registry identifier formats that can be resolved exactly at the issuing provider. Pure (client-safe). */
export const ID_PATTERNS = {
  lei: /^[A-Z0-9]{18}[0-9]{2}$/,
  cve: /^CVE-\d{4}-\d{4,7}$/i,
  ror: /^(https:\/\/ror\.org\/)?0[a-z0-9]{6}\d{2}$/i,
  doi: /^(https:\/\/doi\.org\/)?10\.\d{4,9}\/\S+$/i,
  fdaRecall: /^[FDZ]-\d{3,5}-\d{4}$/i,
  frDoc: /^(19|20)\d{2}-\d{4,6}$/,
  domain: /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i,
} as const;

/** Which live connector can resolve an identifier exactly, if any. */
export function providerForIdentifier(ref: string): { sourceId: string; kind: string } | null {
  const r = ref.trim();
  if (ID_PATTERNS.cve.test(r)) return { sourceId: "nvd-cve", kind: "CVE identifier" };
  if (ID_PATTERNS.lei.test(r.toUpperCase())) return { sourceId: "gleif-lei", kind: "Legal Entity Identifier (LEI)" };
  if (ID_PATTERNS.ror.test(r)) return { sourceId: "ror-orgs", kind: "ROR organization ID" };
  if (ID_PATTERNS.doi.test(r)) return { sourceId: "openalex", kind: "DOI" };
  if (ID_PATTERNS.fdaRecall.test(r)) {
    const p = r[0]!.toUpperCase();
    return { sourceId: p === "F" ? "fda-food-enforcement" : p === "D" ? "fda-drug-enforcement" : "fda-device-enforcement", kind: "FDA recall number" };
  }
  if (ID_PATTERNS.frDoc.test(r)) return { sourceId: "federal-register", kind: "Federal Register document number" };
  const host = r.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (ID_PATTERNS.domain.test(host) && !ID_PATTERNS.doi.test(r)) return { sourceId: "rdap-domain", kind: "Domain name" };
  return null;
}

