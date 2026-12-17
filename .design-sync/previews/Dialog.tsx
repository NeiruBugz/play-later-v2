import {
  Button,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Label,
} from "continue-ui";

export const SyncLibrary = () => (
  <Dialog defaultOpen>
    <DialogTrigger render={<Button variant="outline" />}>Sync</DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Sync your Steam library</DialogTitle>
        <DialogDescription>
          We'll bring in your Steam games and look each one up. You can leave
          this page, and we'll let you know when it's done.
        </DialogDescription>
      </DialogHeader>
      <div className="flex items-center gap-2">
        <Checkbox id="sync-add-all" defaultChecked />
        <Label htmlFor="sync-add-all" className="font-normal">
          Also add all games to my library
        </Label>
      </div>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button>Start sync</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export const ConfirmRemoval = () => (
  <Dialog defaultOpen>
    <DialogContent showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>Remove Hades from your library?</DialogTitle>
        <DialogDescription>
          Your notes stay in the journal. The status and rating are deleted.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Keep it</DialogClose>
        <Button variant="destructive">Remove</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
