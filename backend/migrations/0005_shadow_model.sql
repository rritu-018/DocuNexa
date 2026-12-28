-- Lets a workspace-only dataset be told apart from one trained for everybody.
ALTER TABLE training_datasets
    ADD COLUMN workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE;

COMMENT ON COLUMN training_datasets.workspace_id IS
    'NULL for a dataset built from every workspace that allows a shared model';

-- Finds the newest background run of each document.
CREATE INDEX extraction_runs_shadow_idx
    ON extraction_runs (document_id, model_name, started_at DESC) WHERE is_shadow;
