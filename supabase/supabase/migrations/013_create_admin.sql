-- Retain migration version 013, without creating a privileged account or
-- distributing credentials. Existing installations are unchanged.
-- Provision the first administrator through trusted Auth administration.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
