# User guide

## Two workspaces

| | Training (default) | Public research |
|---|---|---|
| Data | Fictional Harbor County scenario, labelled *Training • Fictional* everywhere | Records collected from approved public sources |
| Needs | Nothing | Owner sign-in; each source approved; `EXTERNAL_COLLECTION_ENABLED=true` (off on the hosted site) |
| Reset | Settings → Reset training scenario | Never reset automatically |

Switch with the mode selector in the top bar. The two never mix: the database refuses synthetic records in the research workspace.

Notebooks are personal analysis space. Do not put restricted, criminal-justice or otherwise non-public records in them; the notebook form asks you to confirm this.

## A 10-minute demo exercise

1. **Command center** (`G C`). The globe shows four events. Select *Seawall Road closure from coastal flooding*. The details panel shows its state (**Disputed**), the evidence and the claims.
2. **Read the evidence.** Note:
   - `rec_2cgdzvy79mb6` (Transport Office, 10:20 AM) said reopening at 6 PM. It is marked **superseded**.
   - `rec_bpxn4t01rwnq` (Transport Office update) corrects it: not before 6 AM Monday.
   - `rec_42796fvdc233` (Coastline Wire) is a syndicated copy of `rec_pzxx6ekd2dje` (Harbor Ledger), grouped and not counted as independent.
   - `rec_1ghw98ezhtqb` (Bayside Courier) reports one lane open, conflicting with the official update, so the event is Disputed.
   - `rec_9n9q9wsc22e0` (community post about a bridge collapse) was retracted by its author and is excluded from findings.
   - `rec_cgg2cp2e288q` contains a prompt-injection attempt. It is shown as quoted text and never acted on.
3. **Right-click** the map (or long-press, or Shift+F10 on a focused item) for the context menu: search here, open details, add to notebook.
4. **Search** (`G S`). Type `seawall road`, press *Preview plan*, read which sources will be used, then *Run search*. The coverage table lists each source's status and ends with "This search cannot establish absence outside the listed coverage."
5. **Vision** (`G V`). Ask "What changed in Harbor County in the last 24 hours?", proceed, and open a citation: it takes you to the original record and its version history.
6. **Notebook.** Notebooks → New, confirm the two acknowledgements, then from the event page *Add evidence to notebook*. Add a note labelled *Confirmed*: it must cite at least one item.
7. **Report.** From the notebook, *Draft report*. Review, then export Markdown or PDF. Every export is labelled Training when it contains fictional data and its SHA-256 is recorded.
8. **Alerts.** Alerts → topic `seawall road`, look back 7 days, *Preview matches*, *Create rule*, *Check now*. A second check creates no duplicates.
9. **Sources.** See each source's state. *Simulate outage* on the Transport Office (training only), re-run the search, and see the partial coverage reported honestly. End the outage.

## Pages

| Page | Key | Purpose |
|---|---|---|
| Command | G C | Globe, event list, time bins, details |
| Search | G S | Plan → preview → run, with coverage |
| Vision | G V | Ask a question; answers separate known, reported, disputed and unknown, with citations |
| Explore | G E | Browse by topic, place and source |
| Graph | G G | Explainable relationships; every edge names its evidence |
| Timeline | G T | Dated events; undated ones listed separately |
| Notebooks | G N | Evidence, labelled notes, review tasks, uploads |
| Reports | G R | Versioned drafts, owner review, exports |
| Alerts | G A | Watch rules and deduplicated alerts |
| Sources | G O | Registry, rights, status, outages |
| Settings | G , | Time zone, theme, motion, density, defaults, reset |
| Help | G H or ? | Shortcuts and limits |

Ctrl+K opens the command palette.

## Assistant: no model required

The assistant works without any model: it composes answers from claims and evidence and refuses to state anything it cannot cite. With a local model configured, wording improves; citations are still validated. It never searches for or profiles private people.

## Limits

Coverage is only what connected sources publish. Times show their precision (exact, approximate, date, published-only, unknown). Locations show their type (exact site, approximate, area, mentioned, unlocated); unlocated records are never pinned on the map.

## Accessibility

Full keyboard use (skip link, focus rings, G-shortcuts, Shift+F10 menus), screen-reader labels, table alternatives for the map, graph and timeline, light/dark/high-contrast themes, and reduced motion (system setting or Settings → Motion). Automated axe scans pass on every page (QA_RESULTS.md).
