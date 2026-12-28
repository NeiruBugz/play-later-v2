import { useState } from "react";
import { ImageLightbox } from "continue-ui";

const scene = (sky: string, hill: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90" fill="${sky}"/><circle cx="118" cy="28" r="10" fill="#f6f1e7"/><path d="M0 64L38 40L70 62L104 36L160 68V90H0Z" fill="${hill}"/></svg>`
  )}`;

const screenshots = [
  { src: scene("#55405c", "#2c2030"), alt: "Ridge at dusk" },
  { src: scene("#7a5a3c", "#3d2c1d"), alt: "Desert at noon" },
  { src: scene("#3f5a63", "#1e2d33"), alt: "Lake before rain" },
];

export const Screenshots = () => {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(true);
  return (
    <ImageLightbox
      images={screenshots}
      open={open}
      index={index}
      onOpenChange={setOpen}
      onIndexChange={setIndex}
    />
  );
};
