-- User-directed extraction: the person says, in their own words, what they
-- want out of a document, and the requested values are stored next to the
-- canonical fields so review, correction history and export all apply to them.

ALTER TABLE documents
    ADD COLUMN extraction_instructions TEXT,
    -- Things the reviewer must know about the run itself (skipped pages,
    -- truncated text, AI unavailable). Kept outside validation_results because
    -- those rows are rebuilt on every validation re-run.
    ADD COLUMN processing_warnings TEXT[] NOT NULL DEFAULT '{}',
    ADD CONSTRAINT documents_extraction_instructions_len
        CHECK (char_length(extraction_instructions) BETWEEN 1 AND 2000);

-- Requested fields use keys prefixed with "custom."; the label is the wording
-- shown to people and position keeps the order in which values were requested.
ALTER TABLE document_fields
    ADD COLUMN label TEXT,
    ADD COLUMN position INTEGER;
