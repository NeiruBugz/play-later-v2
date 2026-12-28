import { Separator } from "continue-ui";

export const Horizontal = () => (
  <div className="flex max-w-sm flex-col gap-3 text-sm">
    <span>Hollow Knight</span>
    <Separator />
    <span>Outer Wilds</span>
  </div>
);

export const Vertical = () => (
  <div className="flex h-5 items-center gap-3 text-sm text-muted-foreground">
    <span>Switch</span>
    <Separator orientation="vertical" />
    <span>42 hours</span>
    <Separator orientation="vertical" />
    <span>3 notes</span>
  </div>
);
