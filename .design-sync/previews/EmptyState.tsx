import { EmptyState, Icons } from "continue-ui";

export const FirstRun = () => (
  <EmptyState
    spacing="comfortable"
    icon={Icons.Library}
    title="No games yet"
    description="Start your library by adding a game, or import your games from Steam."
    action={{ label: "Add a game", variant: "outline", onClick: () => {} }}
    secondaryAction={{
      label: "Import from Steam",
      variant: "outline",
      to: "/steam/games",
    }}
  />
);

export const NoMatches = () => (
  <EmptyState
    spacing="comfortable"
    icon={Icons.SearchX}
    title="Nothing matches these filters"
    description="No games in your library match the current filters."
    action={{ label: "Clear filters", variant: "outline", onClick: () => {} }}
  />
);

export const Compact = () => (
  <EmptyState
    spacing="compact"
    title="No notes yet"
    description="Log time on a game or write a note. Either is enough."
  />
);
