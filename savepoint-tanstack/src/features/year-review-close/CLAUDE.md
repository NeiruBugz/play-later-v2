# Feature: year-review-close

The year-end sweep (spec 033, tech 2.6). Run by the `year-review-close` Lambda;
no web caller.

## Structure

- `model/messages` - Zod `v:1` messages discriminated by `kind`:
  `sweep { year?, cursor? }` and `close { userId, year }`.
- `api/year-review-close.worker` - `runYearReviewCloseMessage({ message, receiveCount, queue, now? })`.
  `sweep` lists one page with `listUsersToClose`, sends `close` messages with
  `sendBatch`, then the next `sweep` (with the resolved `year`) whenever
  `nextCursor` is set, even if the page listed nobody. `close` calls
  `closeYearReview(..., "SCHEDULED")`.

## Error policy

- `NotFoundError` (deleted user) and `ConflictError` (year not over; the sweep
  only lists ended years) are acked with a warning.
- Anything else rethrows; the Lambda adapter reports a batch item failure.
- Redelivery is safe: closing an already closed recap returns the stored snapshot.

## Scheduler input

`{"v":1,"kind":"sweep"}`. The year defaults to the current UTC year - 1.

The EventBridge Scheduler schedule `savepoint-prod-year-review-sweep`
(`cron(0 14 1-3 1 ? *)`, UTC) posts it to `savepoint-prod-storefront-year-review-close`
on Jan 1 to 3; the Jan 2 and Jan 3 runs are idempotent catch-ups. A recap the
sweep has not closed yet is closed on first read by `getYearReviewPageDataWorker`
(`features/view-year-review`), which calls the same `closeYearReview` with source
`"READ"`. Infra and rollback: `infra/docs/storefront-sync-runbook.md`; the decision:
ADR-010 in `context/product/architecture.md`.
