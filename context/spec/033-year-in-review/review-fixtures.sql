-- Spec 033 review fixtures for audit_full (rich open recap) and audit_empty (no activity). LOCAL DB ONLY.
-- Apply after the 026 seed (capture's --reseed does this).
-- Run: docker exec -i savepoint-postgres psql -v ON_ERROR_STOP=1 -U postgres -d savepoint-db < review-fixtures.sql
-- Idempotent: every fixture game (igdbId 903300001-903300006) is deleted with its library, play and note rows,
-- then re-created; the audit users' year-in-review and Steam history rows are wiped first.
-- Dated inside the current calendar year, so run it in December: the recap is OPEN only from Dec 1 (functional spec 2.1).
--
-- What the fixtures cover (audit_full, recap year = the current year):
--   Hollow Lantern    Playing, red cover, tinted Most-evenings game (the opening and the Home card take its tint),
--                     a 6-line note (clamped to 3 lines with Read more), the game of the year, the lead of "Continue ... ?"
--   Starfall Courier  Done / Finished in February, a "Stayed with you" note
--   Salt & Ember      carried over from last year ("Still playing from"), Done / Let go in July, greyscale cover
--   long-title game   Done / Finished in September, title long enough to wrap on a 360 px phone
--   Quiet Hours       no cover, abandoned play, WANT
--   Tidewrack         Up Next with no activity this year (shows as a carried cover)
--   Kettle Ridge      off-library Steam row (June, with 5 achievements) -> "on Steam" pill, no link, no cover
--   Hollow Lantern also carries Steam minutes through a library-merged Steam row
-- The 026 seed adds its own Playing / Up Next games on top.
-- audit_empty has no username; its generatedHandle is pinned to review-033-empty so the screen can address it.

CREATE FUNCTION pg_temp.review_ts(year_offset int, month int, day int) RETURNS timestamp AS $$
  SELECT make_timestamptz(EXTRACT(YEAR FROM now())::int + year_offset, month, day, 12, 0, 0, 'UTC') AT TIME ZONE 'UTC'
$$ LANGUAGE sql;

DO $$
DECLARE
  full_id  text := (SELECT id FROM "user" WHERE email = 'audit_full@savepoint.local');
  empty_id text := (SELECT id FROM "user" WHERE email = 'audit_empty@savepoint.local');
  friend_id text := (SELECT id FROM "user" WHERE email = 'audit_friend@savepoint.local');
  recap_year int := EXTRACT(YEAR FROM now())::int;
  long_title text := 'The Extraordinarily Long Chronicle of the Lighthouse Keeper''s Final Voyage Across the Sea of Forgotten Names: Definitive Edition';
  row record;
BEGIN
  IF full_id IS NULL OR empty_id IS NULL THEN
    RAISE EXCEPTION 'audit accounts missing: sign them up and run the 026 seed first';
  END IF;

  DELETE FROM "YearReview"             WHERE "userId" IN (full_id, empty_id, friend_id);
  DELETE FROM "SteamPlaytimeDelta"     WHERE "userId" IN (full_id, empty_id, friend_id);
  DELETE FROM "SteamLastPlayed"        WHERE "userId" IN (full_id, empty_id, friend_id);
  DELETE FROM "SteamAchievementUnlock" WHERE "userId" IN (full_id, empty_id, friend_id);
  DELETE FROM "SteamAchievementProbe"  WHERE "userId" IN (full_id, empty_id, friend_id);
  DELETE FROM "ImportedGame" WHERE "userId" = full_id AND "storefrontGameId" IN ('990033001', '990033002');
  DELETE FROM "Game" WHERE "igdbId" BETWEEN 903300001 AND 903300006;

  UPDATE "user" SET "timeZone" = 'UTC', "eveningMinutes" = 105, "updatedAt" = now() WHERE id IN (full_id, empty_id);
  UPDATE "user" SET "generatedHandle" = 'review-033-empty', "updatedAt" = now() WHERE id = empty_id;

  INSERT INTO "Game" (id, "igdbId", title, slug, "coverImage", "coverHue", "coverChroma", "coverTintComputedAt", "updatedAt")
  VALUES
    ('review-033-lantern', 903300001, 'Hollow Lantern',    'review-033-hollow-lantern', 'https://images.igdb.com/igdb/image/upload/t_cover_big/co2y6s.jpg', 25,  0.2,  now(), now()),
    ('review-033-courier', 903300002, 'Starfall Courier',  'review-033-starfall-courier', 'https://images.igdb.com/igdb/image/upload/t_cover_big/co20n4.jpg', 135, 0.15, now(), now()),
    ('review-033-ember',   903300003, 'Salt & Ember',      'review-033-salt-and-ember', 'https://images.igdb.com/igdb/image/upload/t_cover_big/coctc7.jpg', 260, 0.01, now(), now()),
    ('review-033-long',    903300004, long_title,          'review-033-the-extraordinarily-long-chronicle', 'https://images.igdb.com/igdb/image/upload/t_cover_big/co20n4.jpg', 300, 0.12, now(), now()),
    ('review-033-quiet',   903300005, 'Quiet Hours',       'review-033-quiet-hours', NULL, NULL, NULL, NULL, now()),
    ('review-033-tide',    903300006, 'Tidewrack',         'review-033-tidewrack', 'https://images.igdb.com/igdb/image/upload/t_cover_big/co20n4.jpg', 200, 0.1, now(), now());

  -- Library: game, status, outcome, upNext, startedAt (month, day, yearOffset), statusChangedAt (month, day)
  FOR row IN SELECT * FROM (VALUES
    ('review-033-lantern', 'PLAYING', NULL,       NULL, 0, 3,  8,  3,  8),
    ('review-033-courier', 'DONE',    'FINISHED', NULL, 0, 1,  12, 2,  20),
    ('review-033-ember',   'DONE',    'LET_GO',   NULL, -1, 10, 5, 7,  2),
    ('review-033-long',    'DONE',    'FINISHED', NULL, 0, 8,  20, 9,  28),
    ('review-033-quiet',   'WANT',    NULL,       NULL, 0, 10, 2,  11, 21),
    ('review-033-tide',    'WANT',    NULL,       5,    0, NULL, NULL, 12, 1)
  ) AS t(game_id, status, outcome, up_next, start_offset, start_month, start_day, changed_month, changed_day)
  LOOP
    INSERT INTO "LibraryItem" ("userId", "gameId", status, platform, "hasBeenPlayed", "isOwned", "upNextPosition",
                               "startedAt", "completedAt", "doneOutcome", "createdAt", "updatedAt", "statusChangedAt")
    VALUES (full_id, row.game_id, row.status::"LibraryItemStatus", 'PC', row.start_month IS NOT NULL, true, row.up_next,
            CASE WHEN row.start_month IS NOT NULL THEN pg_temp.review_ts(row.start_offset, row.start_month, row.start_day) END,
            CASE WHEN row.status = 'DONE' THEN pg_temp.review_ts(0, row.changed_month, row.changed_day) END,
            row.outcome::"DoneOutcome",
            pg_temp.review_ts(-1, 9, 1), now(), pg_temp.review_ts(0, row.changed_month, row.changed_day));
  END LOOP;

  -- Plays: one per game that was ever started. Salt & Ember runs from last October into July; Quiet Hours was abandoned.
  FOR row IN SELECT * FROM (VALUES
    ('review-033-lantern', 'PLAYING',   0,  3, 8,  NULL::int, NULL::int, 0),
    ('review-033-courier', 'FINISHED',  0,  1, 12, 0, 2,  20),
    ('review-033-ember',   'ABANDONED', -1, 10, 5, 0, 7,  2),
    ('review-033-long',    'FINISHED',  0,  8, 20, 0, 9,  28),
    ('review-033-quiet',   'ABANDONED', 0,  10, 2, 0, 11, 21)
  ) AS t(game_id, status, start_offset, start_month, start_day, end_offset, end_month, end_day)
  LOOP
    INSERT INTO "Playthrough" (id, "libraryItemId", ordinal, kind, status, platform, "startedAt", "finishedAt", "playtimeMinutes", "updatedAt")
    SELECT gen_random_uuid()::text, li.id, 1, 'FIRST', row.status::"PlaythroughStatus", 'PC',
           pg_temp.review_ts(row.start_offset, row.start_month, row.start_day),
           CASE WHEN row.end_month IS NOT NULL THEN pg_temp.review_ts(row.end_offset, row.end_month, row.end_day) END,
           0, now()
    FROM "LibraryItem" li WHERE li."userId" = full_id AND li."gameId" = row.game_id;
  END LOOP;

  -- Notes: game, month, day, minutes (NULL = none), prompt, text. Hollow Lantern leads on minutes (Most evenings).
  FOR row IN SELECT * FROM (VALUES
    ('review-033-courier', 1,  15, 90,   NULL,     'Learned the delivery routes in an evening.'),
    ('review-033-courier', 2,  20, NULL, 'STAYED', 'The last delivery stayed with me for a week. I keep thinking about the empty station and the unsent letter.'),
    ('review-033-ember',   1,  18, 60,   NULL,     'Back to the salt flats after the holidays.'),
    ('review-033-ember',   5,  9,  45,   NULL,     'Found the ember forge.'),
    ('review-033-lantern', 3,  10, 120,  NULL,     'First night in the lighthouse, slow and quiet.'),
    ('review-033-lantern', 3,  17, 150,  NULL,     E'Spent the whole evening on the second lamp puzzle.\nThe trick was reading the tide table backwards, which I only saw after an hour of walking in circles.\nEvery time I thought I was done another door opened below the stairs.\nThe music in the lower cellar is the best thing in the game so far.\nI want to go back with a notebook and map every room properly.\nNot sure this is a game for a quick session, and I do not mind.'),
    ('review-033-lantern', 4,  5,  420,  NULL,     'Long Sunday session, finished the harbour chapter.'),
    ('review-033-lantern', 6,  14, 300,  NULL,     'Short visits, mostly lamp upgrades.'),
    ('review-033-lantern', 10, 9,  540,  NULL,     'Cleared the cellar and found the second ending hint.'),
    ('review-033-lantern', 12, 3,  480,  NULL,     'Back in the lighthouse before the year ends.'),
    ('review-033-long',    8,  22, 90,   NULL,     'Chapter one done, the title screen alone takes a minute to read.'),
    ('review-033-long',    9,  3,  60,   NULL,     'Halfway through the voyage.'),
    ('review-033-long',    9,  28, 120,  NULL,     'Finished the voyage.'),
    ('review-033-quiet',   10, 4,  45,   NULL,     'A calm one, but not for me right now.'),
    ('review-033-quiet',   11, 4,  30,   NULL,     NULL)
  ) AS t(game_id, month, day, minutes, prompt, content)
  LOOP
    INSERT INTO "JournalEntry" (id, kind, content, "playedMinutes", prompt, tags, "userId", "gameId", "libraryItemId", "playthroughId", "createdAt", "updatedAt")
    SELECT gen_random_uuid()::text, 'QUICK', COALESCE(row.content, ''), row.minutes, row.prompt::"JournalPrompt", ARRAY['review-fixture-033'],
           full_id, g.id, li.id, p.id, pg_temp.review_ts(0, row.month, row.day), pg_temp.review_ts(0, row.month, row.day)
    FROM "Game" g
    JOIN "LibraryItem" li ON li."gameId" = g.id AND li."userId" = full_id
    LEFT JOIN "Playthrough" p ON p."libraryItemId" = li.id AND p.ordinal = 1
    WHERE g.id = row.game_id;
  END LOOP;

  -- Steam (audit_full is already connected by the 026 seed): one off-library row and one merged into Hollow Lantern
  INSERT INTO "ImportedGame" (id, name, storefront, "storefrontGameId", playtime, "igdbMatchStatus", "userId", "gameId", "updatedAt")
  VALUES
    ('review-033-steam-kettle',  'Kettle Ridge',   'STEAM', '990033001', 300, 'UNMATCHED', full_id, NULL, now()),
    ('review-033-steam-lantern', 'Hollow Lantern', 'STEAM', '990033002', 120, 'MATCHED',   full_id, 'review-033-lantern', now())
  ON CONFLICT (id) DO UPDATE SET "gameId" = EXCLUDED."gameId", "deletedAt" = NULL, "updatedAt" = now();

  INSERT INTO "SteamLastPlayed" (id, "userId", "storefrontGameId", "playedAt") VALUES
    (gen_random_uuid()::text, full_id, '990033001', pg_temp.review_ts(0, 6, 21)),
    (gen_random_uuid()::text, full_id, '990033002', pg_temp.review_ts(0, 12, 1));

  INSERT INTO "SteamPlaytimeDelta" (id, "userId", "storefrontGameId", minutes, "recordedAt") VALUES
    (gen_random_uuid()::text, full_id, '990033001', 150, pg_temp.review_ts(0, 12, 2)),
    (gen_random_uuid()::text, full_id, '990033002', 90,  pg_temp.review_ts(0, 12, 2));

  INSERT INTO "SteamAchievementUnlock" (id, "userId", "storefrontGameId", "apiName", "unlockedAt")
  SELECT gen_random_uuid()::text, full_id, '990033001', 'ACH_' || n, pg_temp.review_ts(0, 6, 21)
  FROM generate_series(1, 5) AS n;

  -- Recap row: unopened (Home shows the card), with the game of the year picked. Screens re-open or re-close as needed.
  INSERT INTO "YearReview" (id, "userId", year, status, "timeZone", "firstOpenedAt", "gotyKey", "updatedAt")
  VALUES (gen_random_uuid()::text, full_id, recap_year, 'OPEN', 'UTC', NULL, 'lib:review-033-lantern', now());
END $$;
