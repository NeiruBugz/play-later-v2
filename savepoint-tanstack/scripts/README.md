# Scripts

## backfill-game-enrichment

One-off, rerunnable backfill of IGDB enrichment onto `Game` rows that lack any of it: times to beat (`timesToBeatFetchedAt IS NULL`), cover tint (`coverTintComputedAt IS NULL`) and genres and themes (`categoriesFetchedAt IS NULL`). Asks IGDB for 10 games per request. A batch can send two requests at once (times and categories), so batches start 600 ms apart, which keeps it under IGDB's 4 requests per second. A game IGDB has no times or categories for is stamped as fetched, so a rerun makes no IGDB calls for it.

Prints two lines:

- `N of M games have a credits time, K have a cover tint`
- `N of M games have their genres and themes checked, K of those have at least one`

"Checked" counts every game whose categories were asked of IGDB, including games IGDB files under none; "at least one" counts only checked games with a genre or theme link.

```bash
pnpm --filter savepoint-tanstack backfill:enrichment
```

Runs against the database in `POSTGRES_PRISMA_URL` from `.env`; point it at the target environment deliberately.

### Before deploying genres and themes (spec 032)

Legacy `Genre` and `GameGenre` rows from the Next.js era may exist in the target database. They are harmless (the writer skips a name or slug that collides under another IGDB id, and every taste query requires `categoriesFetchedAt IS NOT NULL`), but check first:

```sql
SELECT count(*) FROM "Genre";
SELECT count(*) FROM "GameGenre";
```

### After deploying genres and themes

Run the backfill once, right after the migration and the new code are live. Until it has run, only games opened or added since the deploy have categories, so taste suggestions stay thin. Rerunning is safe.
