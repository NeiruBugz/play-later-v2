import { Badge, Icons } from "continue-ui";

export const Variants = () => (
  <div className="flex flex-wrap items-center gap-2">
    <Badge>New</Badge>
    <Badge variant="secondary">Co-op</Badge>
    <Badge variant="outline">Roguelike</Badge>
    <Badge variant="subtle">PC</Badge>
    <Badge variant="destructive">Failed</Badge>
  </div>
);

export const Platforms = () => (
  <div className="flex flex-wrap items-center gap-2">
    <Badge variant="subtle">PlayStation 5</Badge>
    <Badge variant="subtle">Switch</Badge>
    <Badge variant="subtle">Xbox Series X</Badge>
  </div>
);

export const WithIcon = () => (
  <Badge variant="outline">
    <Icons.Star data-icon="inline-start" />
    Game of the year
  </Badge>
);
