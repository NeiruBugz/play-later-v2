import { useState } from "react";
import {
  Button,
  Input,
  Label,
  ModalBody,
  ModalFooter,
  ResponsiveModal,
  Textarea,
} from "continue-ui";

export const LogTime = () => {
  const [open, setOpen] = useState(true);
  return (
    <ResponsiveModal
      open={open}
      onOpenChange={setOpen}
      title="Log time"
      description="Hollow Knight, Switch"
    >
      <ModalBody className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="log-hours">Hours</Label>
          <Input id="log-hours" type="number" defaultValue="2" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="log-note">Note</Label>
          <Textarea
            id="log-note"
            placeholder="What happened? Only if you feel like it."
          />
        </div>
      </ModalBody>
      <ModalFooter>
        <Button variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button>Save</Button>
      </ModalFooter>
    </ResponsiveModal>
  );
};
