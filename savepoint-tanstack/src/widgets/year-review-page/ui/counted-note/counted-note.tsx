import { useId } from "react";

import type { CountedNoteProps } from "./counted-note.type";

const NOVEMBER_RECORDING_YEAR = 2026;

export function CountedNote({
  year,
  steamConnected,
  achievementsPrivate,
}: CountedNoteProps) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="max-w-2xl border-t pt-5 text-base text-muted-foreground md:text-sm"
    >
      <h2 id={headingId} className="mb-2 font-semibold text-foreground">
        What&apos;s counted
      </h2>
      <ul className="flex list-disc flex-col gap-1.5 pl-[18px]">
        <li>
          &quot;Games played&quot; covers games you had Playing, wrote a session
          for, or played on Steam.
        </li>
        <li>
          &quot;Time played&quot; is the time you logged plus Steam hours
          recorded at your syncs, added together.
        </li>
        {steamConnected ? (
          <>
            <li>
              Steam hours are counted from your first sync after the year in
              review arrived, at the date of each sync.
            </li>
            <li>Sync Steam before the year ends to include December.</li>
            {achievementsPrivate ? (
              <li>
                Achievements aren&apos;t shown because your Steam game details
                are private.
              </li>
            ) : null}
          </>
        ) : null}
        {year === NOVEMBER_RECORDING_YEAR ? (
          <li>
            Continue? began recording play dates and endings automatically in
            November {NOVEMBER_RECORDING_YEAR}, so parts of your{" "}
            {NOVEMBER_RECORDING_YEAR} may be missing.
          </li>
        ) : null}
      </ul>
    </section>
  );
}
