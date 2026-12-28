import { Button, Icons } from "continue-ui";

export const Variants = () => (
  <div className="flex flex-wrap items-center gap-3">
    <Button>Log time</Button>
    <Button variant="outline">Not tonight</Button>
    <Button variant="secondary">Add to Up Next</Button>
    <Button variant="ghost">Skip</Button>
    <Button variant="destructive">Remove from library</Button>
    <Button variant="link">See all notes</Button>
  </div>
);

export const Sizes = () => (
  <div className="flex flex-wrap items-center gap-3">
    <Button size="lg">Start playing</Button>
    <Button>Start playing</Button>
    <Button size="sm">Start playing</Button>
    <Button size="xs">Start playing</Button>
  </div>
);

export const WithIcon = () => (
  <div className="flex flex-wrap items-center gap-3">
    <Button>
      <Icons.Plus data-icon="inline-start" />
      Add a game
    </Button>
    <Button variant="outline">
      Import from Steam
      <Icons.ArrowRight data-icon="inline-end" />
    </Button>
    <Button variant="outline" size="icon" aria-label="Edit note">
      <Icons.Pencil />
    </Button>
    <Button variant="ghost" size="icon" aria-label="More actions">
      <Icons.MoreHorizontal />
    </Button>
  </div>
);

export const States = () => (
  <div className="flex flex-wrap items-center gap-3">
    <Button loading>Saving</Button>
    <Button disabled>Save changes</Button>
    <Button variant="outline" disabled>
      Cancel
    </Button>
  </div>
);
