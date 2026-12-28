import { Button, CoverTint, GameCover, StatusChip } from "continue-ui";

export const ContinuePanel = () => (
  <CoverTint
    tint={{ hue: 250, chroma: 0.04 }}
    variant="panel"
    className="rounded-2xl p-5"
  >
    <div className="flex items-start gap-4">
      <GameCover src={null} name="Hollow Knight" size="xs" className="w-20" />
      <div className="flex flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-2xl leading-tight font-semibold">
            <span style={{ color: "var(--tint-ink)" }}>Continue</span> Hollow
            Knight?
          </h2>
          <p className="text-sm text-muted-foreground">
            Last played on Sunday, Switch
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button>Log time</Button>
          <Button variant="outline">Not tonight</Button>
        </div>
      </div>
    </div>
  </CoverTint>
);

export const PageTop = () => (
  <CoverTint
    tint={{ hue: 30, chroma: 0.04 }}
    variant="header"
    className="px-6 pt-6 pb-8"
  >
    <div className="flex flex-col gap-2">
      <h1 className="font-display text-3xl font-bold tracking-tight">Hades</h1>
      <p className="text-sm text-muted-foreground">Supergiant Games, 2020</p>
      <StatusChip status="done" />
    </div>
  </CoverTint>
);

export const NoTint = () => (
  <CoverTint tint={null} variant="panel" className="rounded-2xl p-5">
    <h2 className="text-xl font-semibold">Nothing tonight is fine too.</h2>
    <p className="text-sm text-muted-foreground">
      Your games will be here when you come back.
    </p>
  </CoverTint>
);
