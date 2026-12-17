import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Button,
  Icons,
} from "continue-ui";

export const Warning = () => (
  <Alert variant="warning">
    <Icons.TriangleAlertIcon />
    <AlertTitle>Your Steam profile is private</AlertTitle>
    <AlertDescription>
      Set game details to public in Steam, then sync again.
    </AlertDescription>
  </Alert>
);

export const Variants = () => (
  <div className="flex flex-col gap-3">
    <Alert>
      <Icons.InfoIcon />
      <AlertTitle>14 games still need a match</AlertTitle>
      <AlertDescription>Review them whenever you like.</AlertDescription>
    </Alert>
    <Alert variant="info">
      <Icons.InfoIcon />
      <AlertTitle>A sync is already running</AlertTitle>
    </Alert>
    <Alert variant="success">
      <Icons.CircleCheckIcon />
      <AlertTitle>198 games matched</AlertTitle>
    </Alert>
    <Alert variant="error">
      <Icons.OctagonXIcon />
      <AlertTitle>Steam didn't answer</AlertTitle>
      <AlertDescription>Nothing was changed. Try again later.</AlertDescription>
    </Alert>
  </div>
);

export const WithAction = () => (
  <Alert>
    <Icons.Download />
    <AlertTitle>New games found on Steam</AlertTitle>
    <AlertDescription>3 games were added since your last sync.</AlertDescription>
    <AlertAction>
      <Button size="xs" variant="outline">
        Review
      </Button>
    </AlertAction>
  </Alert>
);
