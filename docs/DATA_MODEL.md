# Data model

Source of truth: `db/migrations/*.sql`. All times are `timestamptz` stored in UTC; IDs are opaque prefixed text (`rec_`, `evt_`, `clm_`, `lnk_`, `nb_`, …), stable for fixtures.

## Identity
- `users` (owner, demo evaluator; `username`, scrypt `password_hash`, `failed_logins`, `locked_until`)
- `workspaces` (`ws_demo` synthetic, `ws_live` public-research; CHECK mode ↔ synthetic)
- `memberships`, `sessions` (SHA-256 of token, CSRF token, expiry), `settings` (per-workspace JSON, `pref.*`, labels, worker heartbeat)

## Sources
- `source_configs` per workspace × source: enabled, approval, status, last success/attempt, newest upstream time, counts, back-off, ETag/Last-Modified, `simulated_outage` (trigger: demo only)
- `connector_runs` per fetch, `quarantine` for invalid items (sanitised sample)
- `jobs`: durable queue (status, attempts, lease, idempotency key, run_after)

## Evidence
- `source_records`: one per source item. Provenance (publisher, source type, canonical URL, retrieved/last-seen), time (occurred start/end, **precision**, original text, source time zone), place (**location type**, label, support, precision in metres, PostGIS geometry), evidence state, record status (current/superseded/retracted/withdrawn), corrections (`corrects_record_id`), syndication (`syndication_group`, `original_record_id`), rights JSON, `synthetic`. Generated `search_tsv`; GIN trigram on title; GiST on geometry. CHECK: unlocated ⇒ no geometry; geometry valid.
- `source_versions`: every content change, with hash and retrieval time
- `events`: grouped happenings with grouping method and rationale, state, severity + basis, review status
- `event_evidence`: record role in an event (supports, disputes, corrects, duplicate, context, retracted) + rationale + method
- `claims`: statement, kind, supporting and conflicting record IDs, review, supersession
- `links`: explainable graph edges; each needs an evidence record unless analyst-made in a notebook

## Work products
- `search_runs`, `search_source_outcomes` (per-source coverage snapshot), `search_hits` (rank, score, why, group key)
- `saved_queries`, `saved_views`, `match_feedback`
- `notebooks` (purpose, classification fixed to non-sensitive, entitlement acknowledgement required), `notebook_items` (record + version, or attachment), `notes` (label, supporting items, history), `review_tasks`, `attachments` + `attachment_blobs`
- `watch_rules`, `alerts` (unique `dedup_key`)
- `reports`, `report_versions` (content + source-version map + provider), `exports` (format + SHA-256)
- `model_runs`, `audit_events`

## Invariants enforced by the database
1. Synthetic records only in synthetic workspaces, and the reverse (trigger).
2. Simulated outages only in the demo workspace (trigger).
3. Unlocated records carry no geometry; geometries are valid (CHECK).
4. Notes in a notebook, items and attachments cascade with the notebook.
5. Alerts are unique per dedup key.
