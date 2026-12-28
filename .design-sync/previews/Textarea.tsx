import { Label, Textarea } from "continue-ui";

export const Note = () => (
  <div className="flex max-w-sm flex-col gap-2">
    <Label htmlFor="note">Note</Label>
    <Textarea
      id="note"
      defaultValue="Beat the Mantis Lords on the ninth try. Stopped there on purpose."
    />
  </div>
);

export const Empty = () => (
  <div className="flex max-w-sm flex-col gap-2">
    <Label htmlFor="first-note">Note</Label>
    <Textarea id="first-note" placeholder="What happened tonight?" />
  </div>
);

export const Invalid = () => (
  <div className="flex max-w-sm flex-col gap-2">
    <Label htmlFor="long-note">Note</Label>
    <Textarea
      id="long-note"
      defaultValue=""
      aria-invalid
      aria-describedby="long-note-error"
    />
    <p id="long-note-error" className="text-sm text-destructive">
      Write something first
    </p>
  </div>
);
