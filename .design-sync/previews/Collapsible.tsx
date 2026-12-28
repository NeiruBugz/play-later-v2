import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Icons,
} from "continue-ui";

const steps = [
  { label: "Add your first game", done: true },
  { label: "Import your Steam library", done: false },
  { label: "Write a note", done: false },
];

const Checklist = ({ defaultOpen }: { defaultOpen: boolean }) => (
  <Collapsible
    defaultOpen={defaultOpen}
    className="max-w-sm rounded-md border bg-card text-card-foreground"
  >
    <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left">
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold">Getting started</span>
        <span className="text-xs text-muted-foreground">1 of 3 complete</span>
      </span>
      <Icons.ChevronDown className="size-4 text-muted-foreground" />
    </CollapsibleTrigger>
    <CollapsibleContent>
      <ul className="divide-y divide-border border-t">
        {steps.map((step) => (
          <li key={step.label} className="flex items-center gap-2 px-4 py-3">
            {step.done ? (
              <Icons.CheckCircle className="size-4 text-success" />
            ) : (
              <Icons.Minus className="size-4 text-muted-foreground" />
            )}
            <span className="text-sm">{step.label}</span>
          </li>
        ))}
      </ul>
    </CollapsibleContent>
  </Collapsible>
);

export const Open = () => <Checklist defaultOpen />;

export const Closed = () => <Checklist defaultOpen={false} />;
