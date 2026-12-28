import { LogoMark } from "continue-ui";

export const Sizes = () => (
  <div className="flex items-center gap-6">
    <LogoMark className="size-16" />
    <LogoMark />
    <LogoMark className="size-5" />
  </div>
);

export const Accent = () => <LogoMark className="size-12 text-accent-text" />;
