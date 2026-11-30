-- Undo 20261130000000_judging_progress.sql. Removes one read-only function; no data is touched.

drop function if exists public.judging_progress();

notify pgrst, 'reload schema';
