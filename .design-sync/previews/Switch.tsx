import { Label, Switch } from "continue-ui";

export const SettingRow = () => (
  <div className="flex max-w-sm items-center justify-between gap-4">
    <div className="flex flex-col gap-1">
      <Label htmlFor="visibility">Public profile</Label>
      <p className="text-sm text-muted-foreground">
        Anyone can see your library and notes.
      </p>
    </div>
    <Switch id="visibility" defaultChecked />
  </div>
);

export const States = () => (
  <div className="flex items-center gap-4">
    <Switch aria-label="On" defaultChecked />
    <Switch aria-label="Off" />
    <Switch aria-label="On, unavailable" defaultChecked disabled />
    <Switch aria-label="Small, on" size="sm" defaultChecked />
    <Switch aria-label="Small, off" size="sm" />
  </div>
);
