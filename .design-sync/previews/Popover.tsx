import {
  Button,
  Icons,
  Label,
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
  Switch,
} from "continue-ui";

export const Filters = () => (
  <Popover defaultOpen>
    <PopoverTrigger render={<Button variant="outline" />}>
      <Icons.SlidersHorizontal data-icon="inline-start" />
      Filters
    </PopoverTrigger>
    <PopoverContent align="start">
      <PopoverHeader>
        <PopoverTitle>Filters</PopoverTitle>
        <PopoverDescription>Narrow down your library.</PopoverDescription>
      </PopoverHeader>
      <div className="flex items-center justify-between">
        <Label htmlFor="owned">Only games I own</Label>
        <Switch id="owned" defaultChecked />
      </div>
      <div className="flex items-center justify-between">
        <Label htmlFor="unrated">Hide unrated</Label>
        <Switch id="unrated" />
      </div>
    </PopoverContent>
  </Popover>
);
