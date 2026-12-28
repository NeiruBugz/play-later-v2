import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
  Icons,
} from "continue-ui";

export const Palette = () => (
  <Command className="h-auto max-w-md border shadow-lg">
    <CommandInput placeholder="Search games or actions" />
    <CommandList>
      <CommandGroup heading="Actions">
        <CommandItem>
          <Icons.Plus />
          Add a game
          <CommandShortcut>A</CommandShortcut>
        </CommandItem>
        <CommandItem>
          <Icons.NotebookPen />
          Write a note
          <CommandShortcut>N</CommandShortcut>
        </CommandItem>
      </CommandGroup>
      <CommandSeparator />
      <CommandGroup heading="In your library">
        <CommandItem>
          <Icons.Gamepad2 />
          Hollow Knight
        </CommandItem>
        <CommandItem>
          <Icons.Gamepad2 />
          Outer Wilds
        </CommandItem>
      </CommandGroup>
    </CommandList>
  </Command>
);

export const PlatformPicker = () => (
  <Command className="h-auto max-w-xs border shadow-lg">
    <CommandInput placeholder="Search or add a platform" />
    <CommandList>
      <CommandGroup heading="Your platforms">
        <CommandItem data-checked="true">PC</CommandItem>
        <CommandItem>Switch</CommandItem>
        <CommandItem>PlayStation 5</CommandItem>
      </CommandGroup>
    </CommandList>
  </Command>
);
