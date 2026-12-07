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
