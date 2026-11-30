import type { HTMLAttributes } from "react";

type Props = HTMLAttributes<HTMLElement> & { as?: "div" | "section"; fluid?: boolean };

/** The established atelier page width, shared across all routes. */
export default function Container({
  as: Element = "div",
  className = "",
  fluid = false,
  ...props
}: Props) {
  const width = fluid
    ? "w-[calc(100%_-_100px)] max-[1271px]:w-[calc(100%_-_72px)]"
    : "w-[min(1440px,calc(100%_-_100px))] max-[1271px]:w-[min(1440px,calc(100%_-_72px))]";

  return (
    <Element
      className={`mx-auto ${width} max-[681px]:w-[calc(100%_-_36px)] ${className}`}
      {...props}
    />
  );
}
