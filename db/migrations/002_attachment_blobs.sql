-- Attachment bytes live in the database (works for both local and hosted Postgres).
-- Originals are immutable: no UPDATE path exists in application code.
CREATE TABLE attachment_blobs (
  attachment_id text PRIMARY KEY REFERENCES attachments(id) ON DELETE CASCADE,
  bytes         bytea NOT NULL
);
-- Notebook-scoped links (manual analyst links) cascade with the notebook.
ALTER TABLE links ADD CONSTRAINT links_notebook_fk FOREIGN KEY (notebook_id) REFERENCES notebooks(id) ON DELETE CASCADE;
