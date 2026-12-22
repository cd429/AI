import type { SourceAdapter } from "../types";
import { RECORD_ADAPTERS } from "../adapters/records";
import { RDAP_SPENDING_ADAPTERS } from "../adapters/rdap-spending";

/**
 * Provider plug-in registry. To add an authorized provider, write a server-side adapter module
 * (manifest + request() + normalize(), see docs/PROVIDER_ADAPTERS.md) and append it here. Search,
 * eligibility, permission checks, rate spacing, normalization validation, dedup, attribution and audit
 * are applied by the core for every adapter; nothing else in the application changes.
 */
export const PROVIDER_ADAPTERS: SourceAdapter[] = [...RECORD_ADAPTERS, ...RDAP_SPENDING_ADAPTERS];
