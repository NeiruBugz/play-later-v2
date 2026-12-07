import { GameCover } from "@/shared/ui/game-cover";
import { ModalBody, ResponsiveModal } from "@/shared/ui/responsive-modal";

import type { GameOfTheYearPickerProps } from "./game-of-the-year-picker.type";

export function GameOfTheYearPicker({
  open,
  onOpenChange,
  options,
  currentKey,
  pending,
  onChoose,
}: GameOfTheYearPickerProps) {
  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title="Your game of the year"
      contentClassName="sm:max-w-md"
    >
      <ModalBody className="max-h-[60dvh] overflow-y-auto">
        <ul className="flex flex-col gap-1">
          {options.map(({ key, game }) => (
            <li key={key}>
              <button
                type="button"
                aria-pressed={key === currentKey}
                disabled={pending}
                onClick={() => onChoose(key)}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left text-base transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 aria-pressed:bg-muted md:text-sm"
              >
                <GameCover
                  src={game.coverImageId}
                  name=""
                  size="xs"
                  className="w-9"
                />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {game.title}
                </span>
                {game.kind === "steam" ? (
                  <span className="shrink-0 rounded-full border border-border px-2 text-sm text-muted-foreground md:text-xs">
                    on Steam
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </ModalBody>
    </ResponsiveModal>
  );
}
