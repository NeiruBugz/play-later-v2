import { CoverTint } from "@/shared/ui/cover-tint";

import type { RecapOpeningProps } from "./recap-opening.type";

export function RecapOpening({ year, tint = null }: RecapOpeningProps) {
  return (
    <CoverTint variant="header" tint={tint}>
      <header className="mx-auto max-w-[1080px] px-6 pt-8 pb-11 md:px-8 md:pt-12 md:pb-16">
        <h1 className="flex flex-col gap-1 md:flex-row md:flex-wrap md:items-end md:gap-x-8">
          <span className="block font-display text-[7.25rem] leading-[6.5rem] font-bold tracking-tighter md:text-[12.5rem] md:leading-[10.625rem]">
            {year}
          </span>{" "}
          <span className="block text-xl font-medium md:mb-3.5 md:text-3xl">
            Your year in review
          </span>
        </h1>
      </header>
    </CoverTint>
  );
}
