import { Button, GameCover, Icons, StatusChip } from "continue-ui";

export const Shelf = () => (
  <div className="grid grid-cols-4 gap-4">
    {["Hollow Knight", "Outer Wilds", "Disco Elysium", "Celeste"].map((name) => (
      <GameCover key={name} src={null} name={name} />
    ))}
  </div>
);

export const Sizes = () => (
  <div className="flex items-end gap-4">
    <GameCover src={null} name="Hades" size="lg" />
    <div className="w-28">
      <GameCover src={null} name="Hades" size="fluid" />
    </div>
    <GameCover src={null} name="Gris" size="xs" />
  </div>
);

export const WithOverlays = () => (
  <div className="w-40">
    <GameCover src={null} name="Tunic">
      <div className="absolute top-2 left-2">
        <StatusChip status="playing" />
      </div>
      <div className="absolute right-2 bottom-2">
        <Button size="icon-xs" aria-label="Add a note">
          <Icons.Plus />
        </Button>
      </div>
    </GameCover>
  </div>
);
