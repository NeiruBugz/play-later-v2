import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
} from "continue-ui";

export const Sizes = () => (
  <div className="flex items-center gap-3">
    <Avatar size="lg">
      <AvatarFallback>MR</AvatarFallback>
    </Avatar>
    <Avatar>
      <AvatarFallback>MR</AvatarFallback>
    </Avatar>
    <Avatar size="sm">
      <AvatarFallback>M</AvatarFallback>
    </Avatar>
  </div>
);

export const WithBadge = () => (
  <Avatar size="lg">
    <AvatarFallback>JT</AvatarFallback>
    <AvatarBadge />
  </Avatar>
);

export const Group = () => (
  <AvatarGroup>
    <Avatar>
      <AvatarFallback>MR</AvatarFallback>
    </Avatar>
    <Avatar>
      <AvatarFallback>JT</AvatarFallback>
    </Avatar>
    <Avatar>
      <AvatarFallback>AK</AvatarFallback>
    </Avatar>
    <AvatarGroupCount>+4</AvatarGroupCount>
  </AvatarGroup>
);
