import { RadioGroup, RadioGroupItem } from "continue-ui";

export const EveningLength = () => (
  <RadioGroup
    aria-label="Evening length"
    defaultValue={120}
    className="max-w-sm"
  >
    <RadioGroupItem value={60}>1h</RadioGroupItem>
    <RadioGroupItem value={120}>2h</RadioGroupItem>
    <RadioGroupItem value={180}>3h</RadioGroupItem>
  </RadioGroup>
);

export const DisabledOption = () => (
  <RadioGroup
    aria-label="Edition"
    defaultValue="base"
    className="max-w-sm grid-cols-2"
  >
    <RadioGroupItem value="base">Base game</RadioGroupItem>
    <RadioGroupItem value="deluxe" disabled>
      Deluxe
    </RadioGroupItem>
  </RadioGroup>
);
