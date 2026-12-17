import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "continue-ui";

const sortOptions = [
  { value: "recent", label: "Recently played" },
  { value: "title", label: "Title" },
  { value: "rating", label: "Your rating" },
];

export const SortOpen = () => (
  <Select items={sortOptions} defaultValue="recent" defaultOpen>
    <SelectTrigger aria-label="Sort" className="w-56">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectGroup>
        <SelectLabel>Sort by</SelectLabel>
        {sortOptions.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectGroup>
    </SelectContent>
  </Select>
);

export const Closed = () => (
  <div className="flex flex-col items-start gap-3">
    <Select items={sortOptions} defaultValue="title">
      <SelectTrigger aria-label="Sort" className="w-56">
        <SelectValue />
      </SelectTrigger>
    </Select>
    <Select items={sortOptions}>
      <SelectTrigger aria-label="Sort" size="sm" className="w-56">
        <SelectValue placeholder="Sort by" />
      </SelectTrigger>
    </Select>
    <Select items={sortOptions} defaultValue="rating" disabled>
      <SelectTrigger aria-label="Sort" className="w-56">
        <SelectValue />
      </SelectTrigger>
    </Select>
  </div>
);
