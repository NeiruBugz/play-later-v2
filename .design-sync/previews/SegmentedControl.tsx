import { useState } from "react";
import { Icons, SegmentedControl } from "continue-ui";

export const StatusPicker = () => {
  const [status, setStatus] = useState<"want" | "playing" | "done" | "">(
    "playing"
  );
  return (
    <SegmentedControl
      ariaLabel="Status"
      value={status}
      onValueChange={setStatus}
      options={[
        { value: "want", label: "Want" },
        { value: "playing", label: "Playing" },
        { value: "done", label: "Done" },
      ]}
    />
  );
};

export const WithIcons = () => {
  const [view, setView] = useState<"grid" | "list">("grid");
  return (
    <SegmentedControl
      size="sm"
      ariaLabel="Library view"
      value={view}
      onValueChange={setView}
      options={[
        {
          value: "grid",
          label: "Grid",
          icon: <Icons.LayoutGrid className="size-4" />,
        },
        {
          value: "list",
          label: "List",
          icon: <Icons.LayoutList className="size-4" />,
        },
      ]}
    />
  );
};

export const NothingSelected = () => (
  <SegmentedControl
    ariaLabel="Status"
    value=""
    onValueChange={() => {}}
    options={[
      { value: "want", label: "Want" },
      { value: "playing", label: "Playing" },
      { value: "done", label: "Done", disabled: true },
    ]}
  />
);
