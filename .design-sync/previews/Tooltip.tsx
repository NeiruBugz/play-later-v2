import {
  Button,
  Icons,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "continue-ui";

export const OnIconButton = () => (
  <div className="flex justify-center pt-12">
    <Tooltip defaultOpen>
      <TooltipTrigger
        render={<Button variant="outline" size="icon" aria-label="Up Next" />}
      >
        <Icons.ListPlus />
      </TooltipTrigger>
      <TooltipContent>Add to Up Next</TooltipContent>
    </Tooltip>
  </div>
);

export const RightSide = () => (
  <div className="flex pt-12">
    <Tooltip defaultOpen>
      <TooltipTrigger render={<Button variant="ghost" />}>
        14 evenings
      </TooltipTrigger>
      <TooltipContent side="right">27 hours at 2 hours a night</TooltipContent>
    </Tooltip>
  </div>
);
