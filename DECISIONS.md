# Decisions

Why bin there is the way it is. Newest first; old entries are never edited, only superseded.

### D-003 · 2026-12-23 · Our server gets no free text and no exact visitor position
**Why:** The privacy page says so, and bin names sent by visitors would be shown to other visitors. The fallback bin list therefore uses a position rounded to about 1 km, and bins have no names there.
**Instead of:** Checking every bin against OpenStreetMap on the server: it adds a dependency for a list that only shows when OpenStreetMap is down. Accepted leftover: someone can still add a made-up bin id to that list.
**Status:** active
**Where:** `server/src/db.ts`, `src/lib/binApi.ts`

### D-002 · 2026-12-23 · The map never waits for the bins
**Why:** The loading cover used to stay until the bin search and every map tile were done, which was most of the waiting. Map and bins now load side by side, and the map file is fetched while the home page is read.
**Instead of:** Caching bin searches on our own server: faster still, but it would send every visitor's position to us.
**Status:** active
**Where:** `src/components/map/`

### D-001 · 2026-11-13 · Self-host on hippo, without accounts
**Why:** Off Lovable, nothing new in the stack, and no personal data on our server.
**Instead of:** Keeping Lovable Cloud (Supabase), or moving Supabase along.
**Status:** active
**Where:** PR 16, `deploy/README.md`
