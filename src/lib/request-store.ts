import { AsyncLocalStorage } from "node:async_hooks";

/** Per-request facts that every audit entry should carry (role, documented purpose, case reference). */
export interface RequestFacts {
  role: string | null;
  purpose: string | null;
  caseRef: string | null;
}
export const requestStore = new AsyncLocalStorage<RequestFacts>();
export const currentFacts = (): RequestFacts | undefined => requestStore.getStore();
