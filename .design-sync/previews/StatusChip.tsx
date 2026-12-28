import { Icons, StatusChip } from "continue-ui";

export const AllStatuses = () => (
  <div className="flex flex-wrap items-center gap-2">
    <StatusChip status="want" />
    <StatusChip status="playing" />
    <StatusChip status="done" />
    <StatusChip status="let-go" />
  </div>
);

export const AsMenuTrigger = () => (
  <button
    type="button"
    className="inline-flex min-h-11 cursor-pointer items-center"
    aria-label="Change status"
  >
    <StatusChip status="playing">
      <Icons.ChevronDown aria-hidden="true" />
    </StatusChip>
  </button>
);
