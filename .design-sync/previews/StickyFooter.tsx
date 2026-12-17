import { Button, Input, Label, PageHeader, StickyFooter } from "continue-ui";

export const PhoneForm = () => (
  <form style={{ minHeight: "calc(100dvh - 3rem)" }}>
    <PageHeader title="Edit profile" />
    <div className="flex flex-col gap-2">
      <Label htmlFor="display-name">Display name</Label>
      <Input id="display-name" defaultValue="Mara" />
    </div>
    <StickyFooter className="flex justify-end gap-2">
      <Button type="button" variant="outline">
        Cancel
      </Button>
      <Button type="submit">Save changes</Button>
    </StickyFooter>
  </form>
);
