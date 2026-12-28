-- Database plan, phase 1.
-- 1. Lets account and workspace deletion pass the append-only triggers, while
--    direct edits to those tables stay rejected.
-- 2. Stores the OCR text and the model output of each extraction run.
-- 3. Adds consent, dataset, model-version, evaluation and decision tables.
--    The application does not read or write these yet.
-- 4. Indexes the duplicate lookup.
-- 5. Enables row level security so Supabase's public API roles see nothing.

-- 1. Append-only fixes ------------------------------------------------------
-- pg_trigger_depth() > 1 means the change comes from a foreign key action,
-- not from a statement someone ran directly on the table.
CREATE OR REPLACE FUNCTION reject_audit_mutation() RETURNS trigger AS $$
BEGIN
    IF pg_trigger_depth() > 1 THEN
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;                       -- the workspace is being deleted
        ELSIF NEW.actor_id IS NULL
              AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
            RETURN NEW;                       -- the user is being deleted
        END IF;
    END IF;
    RAISE EXCEPTION 'audit_events are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION reject_field_correction_update() RETURNS trigger AS $$
BEGIN
    IF pg_trigger_depth() > 1 AND NEW.actor_id IS NULL
       AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'document_field_corrections rows are append-only';
END;
$$ LANGUAGE plpgsql;

-- 2. Model versions and what each run saw and produced ----------------------
CREATE TABLE model_versions (
    id UUID PRIMARY KEY,
    task TEXT NOT NULL CHECK (task IN ('extraction', 'decision')),
    name TEXT NOT NULL UNIQUE,
    base_model TEXT NOT NULL,
    artifact_path TEXT,                       -- merged weights or adapter; NULL for hosted APIs
    artifact_sha256 TEXT,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'shadow', 'live', 'retired')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX model_versions_one_live ON model_versions (task) WHERE status = 'live';

CREATE TABLE document_texts (
    document_id UUID PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    ocr_engine TEXT NOT NULL,
    page_count INTEGER NOT NULL CHECK (page_count > 0),
    text_content TEXT NOT NULL,
    text_sha256 TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE extraction_runs
    ADD COLUMN model_version_id UUID REFERENCES model_versions(id) ON DELETE SET NULL,
    ADD COLUMN is_shadow BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN prompt_version TEXT,
    ADD COLUMN raw_output JSONB,
    ADD COLUMN input_tokens INTEGER,
    ADD COLUMN output_tokens INTEGER;

CREATE TABLE document_decisions (
    id UUID PRIMARY KEY,
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    model_version_id UUID REFERENCES model_versions(id) ON DELETE SET NULL,
    question_key TEXT NOT NULL,               -- document_type, review_lane, field_supported:total_amount
    answer TEXT NOT NULL,
    probabilities JSONB NOT NULL,
    is_shadow BOOLEAN NOT NULL DEFAULT TRUE,
    reviewed_answer TEXT,                     -- what a person decided; this is the training label
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT document_decisions_review CHECK ((reviewed_answer IS NULL) = (reviewed_at IS NULL))
);
CREATE INDEX document_decisions_document_idx ON document_decisions (document_id, question_key);

-- 3. Consent, datasets, evaluations -----------------------------------------
-- No row means no consent. Not enforced by the application yet: the
-- OpenAI-compatible provider is still switched on by configuration alone.
CREATE TABLE workspace_ai_consent (
    workspace_id UUID PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
    external_api_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    training_scope TEXT NOT NULL DEFAULT 'none'
        CHECK (training_scope IN ('none', 'own_model_only', 'shared_model')),
    decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
    decided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE training_datasets (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    task TEXT NOT NULL CHECK (task IN ('extraction', 'decision')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE training_examples (
    id UUID PRIMARY KEY,
    dataset_id UUID NOT NULL REFERENCES training_datasets(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    example_key TEXT NOT NULL,                -- 'extraction', or one key per decision question
    split_group TEXT NOT NULL,                -- vendor; a vendor never appears in two splits
    split TEXT NOT NULL CHECK (split IN ('train', 'validation', 'test')),
    input JSONB NOT NULL,                     -- the masked text and question the model is given
    target JSONB NOT NULL,                    -- the approved answer at snapshot time
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (dataset_id, document_id, example_key)
);
CREATE INDEX training_examples_document_idx ON training_examples (document_id);

ALTER TABLE model_versions
    ADD COLUMN trained_on UUID REFERENCES training_datasets(id) ON DELETE RESTRICT;

CREATE TABLE model_evaluations (
    id UUID PRIMARY KEY,
    model_version_id UUID NOT NULL REFERENCES model_versions(id) ON DELETE CASCADE,
    dataset_id UUID NOT NULL REFERENCES training_datasets(id) ON DELETE RESTRICT,
    metrics JSONB NOT NULL,                   -- per-field accuracy, valid JSON rate, cost, latency
    passed BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Duplicate lookup -------------------------------------------------------
-- A looser version of normalize_key() in docunexa-core. Two values with the
-- same normalize_key() always get the same key here; the reverse may not hold,
-- so the query finds candidates and the Rust matcher makes the decision.
-- left() keeps the key inside the btree entry size limit.
CREATE FUNCTION duplicate_lookup_key(value TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = '' AS $$
    SELECT pg_catalog.left(
        pg_catalog.regexp_replace(
            pg_catalog.regexp_replace(pg_catalog.lower(value), '[^a-z0-9]', '', 'g'),
            '^(the)+', ''),
        100)
$$;
CREATE INDEX documents_workspace_number_key_idx
    ON documents (workspace_id, duplicate_lookup_key(document_number));
CREATE INDEX documents_workspace_vendor_key_idx
    ON documents (workspace_id, duplicate_lookup_key(vendor_name));

-- 5. Row level security -----------------------------------------------------
-- No policies on purpose: the Rust API connects as the table owner, which RLS
-- does not restrict. Any other role without BYPASSRLS gets zero rows.
-- A migration that adds a table must enable RLS on it too; an integration test
-- checks this.
DO $$
DECLARE t RECORD;
BEGIN
    FOR t IN SELECT tablename FROM pg_tables
             WHERE schemaname = 'public' AND tablename <> '_sqlx_migrations'
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    END LOOP;
END $$;
