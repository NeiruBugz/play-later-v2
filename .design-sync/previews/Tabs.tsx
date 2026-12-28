import { Tabs, TabsContent, TabsList, TabsTrigger } from "continue-ui";

export const Default = () => (
  <Tabs defaultValue="overview">
    <TabsList>
      <TabsTrigger value="overview">Overview</TabsTrigger>
      <TabsTrigger value="notes">Notes</TabsTrigger>
      <TabsTrigger value="related">Related</TabsTrigger>
    </TabsList>
    <TabsContent value="overview">
      A knight goes down into a ruined kingdom of insects.
    </TabsContent>
    <TabsContent value="notes">3 notes</TabsContent>
    <TabsContent value="related">Silksong</TabsContent>
  </Tabs>
);

export const Line = () => (
  <Tabs defaultValue="library">
    <TabsList variant="line">
      <TabsTrigger value="library">Library</TabsTrigger>
      <TabsTrigger value="activity">Activity</TabsTrigger>
      <TabsTrigger value="year">Year in review</TabsTrigger>
    </TabsList>
    <TabsContent value="library">148 games</TabsContent>
    <TabsContent value="activity">Quiet this week</TabsContent>
    <TabsContent value="year">2026</TabsContent>
  </Tabs>
);

export const Vertical = () => (
  <Tabs defaultValue="profile" orientation="vertical">
    <TabsList>
      <TabsTrigger value="profile">Profile</TabsTrigger>
      <TabsTrigger value="play">Play time</TabsTrigger>
      <TabsTrigger value="steam">Steam</TabsTrigger>
    </TabsList>
    <TabsContent value="profile" className="p-2">
      Your name, picture and who can see them.
    </TabsContent>
    <TabsContent value="play" className="p-2">
      12 hours played this week
    </TabsContent>
    <TabsContent value="steam" className="p-2">
      Steam account connected
    </TabsContent>
  </Tabs>
);
