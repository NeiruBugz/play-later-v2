import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icons,
} from "continue-ui";

export const GameActions = () => (
  <DropdownMenu defaultOpen>
    <DropdownMenuTrigger
      render={<Button variant="outline" size="icon" aria-label="Game actions" />}
    >
      <Icons.MoreHorizontal />
    </DropdownMenuTrigger>
    <DropdownMenuContent>
      <DropdownMenuItem>
        <Icons.NotebookPen />
        Write a note
      </DropdownMenuItem>
      <DropdownMenuItem>
        <Icons.ListPlus />
        Add to Up Next
      </DropdownMenuItem>
      <DropdownMenuItem disabled>
        <Icons.Download />
        Sync from Steam
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive">
        <Icons.Trash2 />
        Remove from library
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

export const ShowPlatforms = () => (
  <DropdownMenu defaultOpen>
    <DropdownMenuTrigger render={<Button variant="outline" />}>
      Platforms
      <Icons.ChevronDown data-icon="inline-end" />
    </DropdownMenuTrigger>
    <DropdownMenuContent>
      <DropdownMenuGroup>
        <DropdownMenuLabel>Show platforms</DropdownMenuLabel>
        <DropdownMenuCheckboxItem checked>PC</DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem checked>Switch</DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem checked={false}>
          PlayStation 5
        </DropdownMenuCheckboxItem>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  </DropdownMenu>
);
