import { useHomeSuggestions } from "@/features/home-suggestions";
import { SectionLabel } from "@/shared/ui/section-label";

import { SuggestionCard } from "../suggestion-card";

export function HomeSuggestions() {
  const suggestions = useHomeSuggestions();
  if (suggestions.length === 0) return null;

  return (
    <section
      aria-labelledby="home-suggestions-heading"
      className="mb-4 animate-in fade-in not-has-[li]:hidden"
    >
      <SectionLabel id="home-suggestions-heading" className="mb-2">
        Something else?
      </SectionLabel>
      <ul className="flex flex-col gap-2 md:grid md:grid-cols-3 md:gap-3">
        {suggestions.map((suggestion) => (
          <SuggestionCard
            key={suggestion.libraryItemId}
            suggestion={suggestion}
          />
        ))}
      </ul>
    </section>
  );
}
