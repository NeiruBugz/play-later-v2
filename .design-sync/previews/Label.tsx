import { Input, Label, Switch } from "continue-ui";

export const AboveField = () => (
  <div className="flex max-w-xs flex-col gap-2">
    <Label htmlFor="platform">Platform</Label>
    <Input id="platform" defaultValue="Switch" />
  </div>
);

export const BesideControl = () => (
  <div className="flex items-center gap-2">
    <Switch id="public" defaultChecked />
    <Label htmlFor="public">Show my profile to everyone</Label>
  </div>
);
