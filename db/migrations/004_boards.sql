-- Investigation Boards: a saved, workspace-scoped evidence wall. Nodes reference existing records/events by id;
-- they never copy source content, so source rights and deletion still apply through the referenced rows.
CREATE TABLE boards (
  id            text PRIMARY KEY,
  workspace_id  text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title         text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  question      text,
  run_id        text REFERENCES search_runs(id) ON DELETE SET NULL,
  layout        text NOT NULL DEFAULT 'radial' CHECK (layout IN ('radial','source','chronology','manual')),
  created_by    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX boards_ws ON boards (workspace_id, updated_at DESC);

CREATE TABLE board_nodes (
  id            text PRIMARY KEY,
  board_id      text NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('question','record','event','source-group','note')),
  ref_id        text,                       -- record id / event id / source family; NULL for question/note
  label         text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 500),
  body          text CHECK (body IS NULL OR char_length(body) <= 4000),  -- analyst note text only
  x             double precision NOT NULL DEFAULT 0,
  y             double precision NOT NULL DEFAULT 0,
  pinned        boolean NOT NULL DEFAULT false,
  hidden        boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, kind, ref_id)
);
CREATE INDEX board_nodes_board ON board_nodes (board_id);

CREATE TABLE board_edges (
  id            text PRIMARY KEY,
  board_id      text NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  from_node     text NOT NULL REFERENCES board_nodes(id) ON DELETE CASCADE,
  to_node       text NOT NULL REFERENCES board_nodes(id) ON DELETE CASCADE,
  rel           text NOT NULL CHECK (rel IN ('answers','from-source','describes-event','disputes-event','corrects','duplicate-of','supports','contradicts','cites','related','note-on')),
  support_record_id text REFERENCES source_records(id) ON DELETE CASCADE,
  rationale     text NOT NULL,
  method        text NOT NULL CHECK (method IN ('fixture','deterministic','analyst')),
  reviewed      boolean NOT NULL DEFAULT false,
  hidden        boolean NOT NULL DEFAULT false,
  UNIQUE (board_id, from_node, to_node, rel)
);
CREATE INDEX board_edges_board ON board_edges (board_id);
