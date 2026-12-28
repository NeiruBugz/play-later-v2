import { SectionLabel } from "continue-ui";

export const AboveContent = () => (
  <section className="flex flex-col gap-2">
    <SectionLabel>Recently played</SectionLabel>
    <p className="text-sm">Outer Wilds, Hades, Tunic</p>
  </section>
);

export const AsSubheading = () => (
  <section className="flex flex-col gap-2">
    <h2 className="text-lg font-semibold">About this game</h2>
    <SectionLabel as="h3">Time to beat</SectionLabel>
    <p className="text-sm">27 hours, about 14 evenings</p>
  </section>
);
