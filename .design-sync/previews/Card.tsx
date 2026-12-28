import {
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Icons,
  StatusChip,
} from "continue-ui";

export const JournalEntry = () => (
  <Card className="max-w-md">
    <CardHeader>
      <CardTitle>The sun went out again</CardTitle>
      <CardDescription>Outer Wilds, 2 hours on PC</CardDescription>
      <CardAction>
        <Button variant="ghost" size="icon-sm" aria-label="Edit note">
          <Icons.Pencil />
        </Button>
      </CardAction>
    </CardHeader>
    <CardContent>
      <p>
        Finally got into the Ash Twin Project. I had walked past the answer for
        six loops and it was on the wall the whole time.
      </p>
    </CardContent>
  </Card>
);

export const WithFooter = () => (
  <Card className="max-w-md">
    <CardHeader>
      <CardTitle>Steam library</CardTitle>
      <CardDescription>Last synced today at 09:40</CardDescription>
    </CardHeader>
    <CardContent>212 games found, 198 matched.</CardContent>
    <CardFooter className="gap-2 border-t">
      <Button>Review matches</Button>
      <Button variant="outline">Sync again</Button>
    </CardFooter>
  </Card>
);

export const Variants = () => (
  <div className="grid gap-4 sm:grid-cols-3">
    {(["default", "flat", "outlined"] as const).map((variant) => (
      <Card key={variant} variant={variant} size="sm">
        <CardHeader>
          <CardTitle>Celeste</CardTitle>
          <CardDescription>Switch</CardDescription>
        </CardHeader>
        <CardContent>
          <StatusChip status="playing" />
        </CardContent>
      </Card>
    ))}
  </div>
);
