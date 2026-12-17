import { Button, Icons, PageHeader } from "continue-ui";

export const TitleOnly = () => <PageHeader title="Up Next" />;

export const WithSubtitle = () => (
  <PageHeader
    title="Journal"
    sub="What you played, and what you thought about it."
  />
);

export const WithActions = () => (
  <PageHeader
    title="Library"
    sub="148 games across 5 platforms"
    actions={
      <>
        <Button variant="outline">
          <Icons.SlidersHorizontal data-icon="inline-start" />
          Filters
        </Button>
        <Button>
          <Icons.Plus data-icon="inline-start" />
          Add a game
        </Button>
      </>
    }
  />
);
