import { UndoToastBody } from "continue-ui";

export const Removed = () => (
  <div className="max-w-sm">
    <UndoToastBody
      message="Removed Hades from Up Next"
      onUndo={() => {}}
      durationMs={2147483647}
    />
  </div>
);
