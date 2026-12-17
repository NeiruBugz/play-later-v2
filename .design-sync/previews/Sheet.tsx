import {
  Button,
  Label,
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Switch,
} from "continue-ui";

export const PhoneFilters = () => (
  <Sheet defaultOpen>
    <SheetTrigger render={<Button variant="outline" />}>Filters</SheetTrigger>
    <SheetContent side="bottom">
      <SheetHeader>
        <SheetTitle>Filters</SheetTitle>
        <SheetDescription>Narrow down your library.</SheetDescription>
      </SheetHeader>
      <SheetBody className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <Label htmlFor="sheet-owned">Only games I own</Label>
          <Switch id="sheet-owned" defaultChecked />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="sheet-unrated">Hide unrated</Label>
          <Switch id="sheet-unrated" />
        </div>
      </SheetBody>
      <SheetFooter>
        <Button>Show 24 games</Button>
        <SheetClose render={<Button variant="ghost" />}>Clear all</SheetClose>
      </SheetFooter>
    </SheetContent>
  </Sheet>
);

export const SidePanel = () => (
  <Sheet defaultOpen>
    <SheetContent side="right">
      <SheetHeader>
        <SheetTitle>What's new</SheetTitle>
        <SheetDescription>December</SheetDescription>
      </SheetHeader>
      <SheetBody>
        <p>Your year in review is ready.</p>
      </SheetBody>
    </SheetContent>
  </Sheet>
);
