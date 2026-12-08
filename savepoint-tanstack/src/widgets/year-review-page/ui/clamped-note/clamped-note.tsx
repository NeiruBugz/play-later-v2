import { useId, useLayoutEffect, useRef, useState } from "react";

import { formatCalendarDay } from "@/shared/lib/date";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

import type { ClampedNoteProps } from "./clamped-note.type";

export function ClampedNote({ localDay, text }: ClampedNoteProps) {
  const textId = useId();
  const textRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const textElement = textRef.current;
    if (!textElement || expanded) return;

    const measure = () =>
      setOverflowing(textElement.scrollHeight > textElement.clientHeight);
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(textElement);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div className="flex flex-col border-t border-[var(--tint-deep)] pt-2.5">
      <time
        dateTime={localDay}
        className="text-sm text-[var(--tint-ink)] md:text-xs"
      >
        {formatCalendarDay(localDay)}
      </time>
      <p
        id={textId}
        ref={textRef}
        className={cn(
          "mt-1 text-base whitespace-pre-wrap md:text-sm",
          !expanded && "line-clamp-3"
        )}
      >
        {text}
      </p>
      {overflowing ? (
        <Button
          variant="link"
          type="button"
          aria-expanded={expanded}
          aria-controls={textId}
          onClick={() => setExpanded((isExpanded) => !isExpanded)}
          className="min-h-11 justify-start px-0"
        >
          {expanded ? "Show less" : "Read more"}
        </Button>
      ) : null}
    </div>
  );
}
