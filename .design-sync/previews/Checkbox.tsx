import { Checkbox, Label } from "continue-ui";

export const WithLabel = () => (
  <div className="flex items-center gap-2">
    <Checkbox id="add-all" defaultChecked />
    <Label htmlFor="add-all" className="font-normal">
      Also add all games to my library
    </Label>
  </div>
);

export const States = () => (
  <div className="flex flex-col gap-3">
    <div className="flex items-center gap-2">
      <Checkbox id="unowned" />
      <Label htmlFor="unowned">Hide games I don't own</Label>
    </div>
    <div className="flex items-center gap-2">
      <Checkbox id="dlc" disabled />
      <Label htmlFor="dlc">Include DLC</Label>
    </div>
    <div className="flex items-center gap-2">
      <Checkbox id="terms" aria-invalid />
      <Label htmlFor="terms">I have read the terms</Label>
    </div>
  </div>
);
