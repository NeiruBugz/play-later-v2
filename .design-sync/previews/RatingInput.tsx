import { useState } from "react";
import { RatingInput } from "continue-ui";

export const ReadOnly = () => (
  <div className="flex flex-col gap-2">
    <RatingInput value={9} />
    <RatingInput value={6} />
    <RatingInput value={null} />
  </div>
);

export const Sizes = () => (
  <div className="flex items-center gap-4">
    <RatingInput value={7} size="sm" />
    <RatingInput value={7} size="md" />
    <RatingInput value={7} size="lg" />
  </div>
);

export const Interactive = () => {
  const [rating, setRating] = useState<number | null>(8);
  return (
    <div className="flex items-center gap-3">
      <RatingInput
        value={rating}
        size="lg"
        readOnly={false}
        onChange={setRating}
        aria-label="Your rating"
      />
      <span className="text-sm text-muted-foreground">
        {rating === null ? "Not rated" : `${rating / 2} of 5`}
      </span>
    </div>
  );
};
