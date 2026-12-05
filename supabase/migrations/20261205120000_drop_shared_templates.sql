-- Remove public shared template snapshots (GROWTH-007). Product moved to a
-- private collection per user; nothing is anon-readable. Forward-only: the
-- original 20261204211653_shared_templates migration stays in history.
-- Dropping the table also drops its policies, indexes, constraints, comments,
-- and grants. The migration created no functions or triggers.
-- Data loss: any published snapshots are discarded.

drop table if exists public.shared_templates cascade;
