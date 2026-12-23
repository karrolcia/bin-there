# Apply the existing migration 20261112120000_harden_rls_write_policies.sql

## Read-only check results

Nothing has been run or changed. The migration is not applied yet, and the live database matches what it expects.

**Already applied? No.**
- The database's migration record ends at `20251110091437`; there is no entry for `20261112120000`.
- Both policies the migration removes still exist.
- None of the eight constraints the migration adds exist, so there is no name clash.

**Current policies**

| Table | Policy | Command | Roles | Condition |
|---|---|---|---|---|
| bin_events | Anyone can insert bin events | INSERT | public | WITH CHECK (true) |
| bin_events | Users can view only their own bin events | SELECT | authenticated | USING (auth.uid() = user_id) |
| user_activities | Anyone can insert activities | INSERT | public | WITH CHECK (true) |
| user_activities | Users can view only their own activities | SELECT | authenticated | USING (auth.uid() = user_id) |

**Current constraints**

| Table | Constraint | Definition |
|---|---|---|
| bin_events | bin_events_pkey | PRIMARY KEY (id) |
| bin_events | bin_events_user_id_fkey | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE SET NULL |
| user_activities | user_activities_pkey | PRIMARY KEY (id) |

No CHECK constraints exist on either table.

**Row-level security** is already on for all five tables the migration names (profiles, bin_events, bin_usage_stats, user_activities, community_bins), so step 2 of the migration changes nothing.

**Other checks**
- All columns the constraints reference exist with the expected types.
- The app's own code does not write to `bin_events` or `user_activities` from the browser; writes go through `track-bin-event` and `track-activity`, which were deployed earlier today using the service role. The migration's stated deploy order is satisfied.
- The migration history check reports no inconsistencies.
- The working tree is clean.

## What I will run after approval

One call to the migration tool, pointing at the file `supabase/migrations/20261112120000_harden_rls_write_policies.sql` so its bytes are used as they are (SHA-256 `10b046a6570c601404bf764740308f4175f5fba71ea171a0f62978d149a35e4f`). I will not retype, reformat or extend the SQL. The tool runs it inside a single transaction: it applies fully or not at all. The file contains no transaction statements of its own.

Full SQL, exactly as in the file:

```sql
-- ==============================================================================
-- SECURITY: remove direct anonymous writes to bin_events and user_activities
-- ==============================================================================
--
-- The anon key is public (it ships in the browser bundle and is committed in
-- .env), so any policy granted to anon/public is effectively granted to the
-- whole internet via the PostgREST API.
--
-- Before this migration both tables had a permissive INSERT policy
-- `WITH CHECK (true)` for every role. Anyone could therefore POST arbitrary rows
-- straight to /rest/v1/bin_events or /rest/v1/user_activities, bypassing the
-- input validation and rate limiting in the edge functions, and could set
-- user_id to another user's id (rows that then show up as that user's history
-- under the "view only their own" SELECT policies).
--
-- The app never inserts into these tables from the browser. All writes go
-- through the track-bin-event and track-activity edge functions, which now use
-- the service role (bypasses RLS) and take user_id only from a verified JWT.
--
-- DEPLOY ORDER: deploy the updated edge functions BEFORE applying this
-- migration. The old function code wrote with the anon key and would start
-- failing once these policies are gone.
-- ==============================================================================

-- 1. Drop the "anyone can insert" policies. With no INSERT policy left for
--    anon/authenticated, RLS denies those inserts; service_role is unaffected.
DROP POLICY IF EXISTS "Anyone can insert bin events" ON public.bin_events;
DROP POLICY IF EXISTS "Anyone can insert activities" ON public.user_activities;

-- 2. Belt and braces: make sure RLS is on for every app table (idempotent).
ALTER TABLE public.profiles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bin_events      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bin_usage_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_bins  ENABLE ROW LEVEL SECURITY;

-- 3. Data constraints mirroring the edge-function validation, so bad rows are
--    rejected even if a future code path forgets to validate. NOT VALID: they
--    apply to new and updated rows only, so existing rows (including any junk
--    written through the old open policies) cannot block this migration.
ALTER TABLE public.bin_events
  ADD CONSTRAINT bin_events_bin_lat_range CHECK (bin_lat BETWEEN -90 AND 90) NOT VALID,
  ADD CONSTRAINT bin_events_bin_lng_range CHECK (bin_lng BETWEEN -180 AND 180) NOT VALID,
  ADD CONSTRAINT bin_events_bin_name_length CHECK (char_length(bin_name) BETWEEN 1 AND 200) NOT VALID,
  ADD CONSTRAINT bin_events_arrival_lat_range CHECK (user_arrival_lat IS NULL OR user_arrival_lat BETWEEN -90 AND 90) NOT VALID,
  ADD CONSTRAINT bin_events_arrival_lng_range CHECK (user_arrival_lng IS NULL OR user_arrival_lng BETWEEN -180 AND 180) NOT VALID;

ALTER TABLE public.user_activities
  ADD CONSTRAINT user_activities_lat_range CHECK (location_lat IS NULL OR location_lat BETWEEN -90 AND 90) NOT VALID,
  ADD CONSTRAINT user_activities_lng_range CHECK (location_lng IS NULL OR location_lng BETWEEN -180 AND 180) NOT VALID,
  ADD CONSTRAINT user_activities_activity_type_length CHECK (char_length(activity_type) BETWEEN 1 AND 50) NOT VALID;
```

## Effect

- Signed-out and signed-in browsers can no longer insert rows directly into `bin_events` or `user_activities`; only the backend functions (service role) can.
- Reading stays as it is: users see only their own rows.
- Eight CHECK constraints are added as NOT VALID, so they apply to new and changed rows only; existing rows are neither checked nor touched.
- No table is dropped, no row is deleted or updated.

## One thing to know before approving

The migration tool keeps its own bookkeeping. Because this project has no `drizzle/` folder yet, applying the migration will create one in the project: a copy of this SQL file plus the tool's journal and snapshot files. The SQL that runs is unchanged and no existing file is edited, but these new bookkeeping files will appear and will be committed with the change. I have no other way to apply a schema change here. If you do not want those files created, reject the plan and tell me.

## After it runs

- Read-only verification: re-list policies and constraints on both tables and confirm the two INSERT policies are gone and the eight constraints exist.
- Report the result, then stop.

## Not included

- No change to the SQL, no extra statements.
- No fix for `spatial_ref_sys` or any other security finding.
- No edits to app code, functions or other files; no function deployment or invocation.
- If the migration fails, nothing is applied; I stop and report the error without retrying a changed version.
