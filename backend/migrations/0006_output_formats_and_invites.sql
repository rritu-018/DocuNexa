-- 1. The file format a request asks for ("... as an Excel file"). NULL means
--    the request named none; the application then offers Excel first.
ALTER TABLE documents
    ADD COLUMN output_format TEXT
        CHECK (output_format IN ('xlsx', 'csv', 'json', 'xml', 'pdf', 'docx', 'html', 'md', 'txt'));

-- 2. Exports in every format, not only CSV.
ALTER TABLE exports DROP CONSTRAINT exports_format_check;
ALTER TABLE exports ADD CONSTRAINT exports_format_check
    CHECK (format IN ('xlsx', 'csv', 'json', 'xml', 'pdf', 'docx', 'html', 'md', 'txt'));

-- 3. Invitations. Roles existed, but nobody could join a workspace. Only the
--    hash of the link's secret is stored.
CREATE TABLE workspace_invites (
    id UUID PRIMARY KEY,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'member', 'reviewer')),
    token_hash TEXT NOT NULL UNIQUE,
    invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- A new invitation to the same address replaces the old link.
    UNIQUE (workspace_id, email)
);
ALTER TABLE workspace_invites ENABLE ROW LEVEL SECURITY;
