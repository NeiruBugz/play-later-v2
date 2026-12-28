import { Input, Label } from "continue-ui";

export const WithLabel = () => (
  <div className="flex max-w-xs flex-col gap-2">
    <Label htmlFor="game-title">Game</Label>
    <Input id="game-title" placeholder="Search for a game" />
  </div>
);

export const Filled = () => (
  <div className="flex max-w-xs flex-col gap-2">
    <Label htmlFor="hours">Hours played</Label>
    <Input id="hours" type="number" inputMode="decimal" defaultValue="3" />
  </div>
);

export const Invalid = () => (
  <div className="flex max-w-xs flex-col gap-2">
    <Label htmlFor="evening">Custom length</Label>
    <Input
      id="evening"
      defaultValue="40"
      aria-invalid
      aria-describedby="evening-error"
    />
    <p id="evening-error" className="text-sm text-destructive">
      Enter between 0.5 and 12 hours
    </p>
  </div>
);

export const Disabled = () => (
  <div className="flex max-w-xs flex-col gap-2">
    <Label htmlFor="email">Email</Label>
    <Input id="email" defaultValue="player@example.com" disabled />
  </div>
);
