
"use client";

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";

import ClientTestimonial from "./ClientTestimonial";

const testimonials = [
  {
    id: "riya-mehta",
    name: "Riya Mehta",
    details: "Interior Designer, Mumbai",
    quote:
      "DCOR HOME has become my go-to partner for custom curtains. The fabric quality, precise measurements, and elegant finishes always impress my clients.",
  },
  {
    id: "ananya-sharma",
    name: "Ananya Sharma",
    details: "Homeowner, Bengaluru",
    quote:
      "The beautiful fabric collection and elegant curtain designs completely transformed our living room. The attention to detail made the entire experience wonderful.",
  },
  {
    id: "rahul-nair",
    name: "Rahul Nair",
    details: "Architect, Kochi",
    quote:
      "DCOR HOME offers an impressive selection of fabrics, textures and colours. Their thoughtful approach makes choosing curtains for modern interiors much easier.",
  },
  {
    id: "priya-krishnan",
    name: "Priya Krishnan",
    details: "Interior Consultant, Chennai",
    quote:
      "The variety of curtain fabrics and sophisticated finishes perfectly complement our interior projects. A wonderful collection for contemporary and classic spaces.",
  },
  {
    id: "vikram-rao",
    name: "Vikram Rao",
    details: "Homeowner, Mysuru",
    quote:
      "We loved exploring the different colours and textures. The curtains bring a warm, comfortable and elegant atmosphere to our home.",
  },
  {
    id: "meera-iyer",
    name: "Meera Iyer",
    details: "Homeowner, Pune",
    quote:
      "Seeing the fabrics in different shades helped us find a soft, neutral curtain that works beautifully with the afternoon light.",
  },
];

const total = testimonials.length;

const slides = [
  testimonials[total - 1],
  ...testimonials,
  testimonials[0],
];

const AUTO_SCROLL_TIME = 5000;
const TRANSITION_TIME = 650;

type Gesture = {
  pointerId: number;
  startX: number;
  startY: number;
  width: number;
  offset: number;
  axis?: "horizontal" | "vertical";
};

export default function ClientTestimonialsSlider() {
  const [index, setIndex] = useState(1);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [ready, setReady] = useState(false);

  const gesture = useRef<Gesture | null>(null);

  // Respect accessibility preferences.
  useEffect(() => {
    const media = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );

    const update = () => {
      setReducedMotion(media.matches);
    };

    update();
    setReady(true);

    media.addEventListener("change", update);

    return () => {
      media.removeEventListener("change", update);
    };
  }, []);

  const autoplay =
    ready &&
    enabled &&
    !reducedMotion &&
    !hovered &&
    !focused &&
    !dragging &&
    !animating;

  // Automatic scrolling every five seconds.
  useEffect(() => {
    if (!autoplay) return;

    const timer = window.setTimeout(() => {
      if (gesture.current) return;

      setAnimating(true);
      setIndex(current => current + 1);
    }, AUTO_SCROLL_TIME);

    return () => window.clearTimeout(timer);
  }, [autoplay, index]);

  // Reset cloned slides without visible jumping.
  useEffect(() => {
    if (!animating) return;

    const timer = window.setTimeout(() => {
      setAnimating(false);

      setIndex(current => {
        if (current === 0) return total;
        if (current === total + 1) return 1;
        return current;
      });
    }, reducedMotion ? 0 : TRANSITION_TIME + 30);

    return () => window.clearTimeout(timer);
  }, [animating, index, reducedMotion]);

  function move(direction: number) {
    if (animating) return;

    setOffset(0);

    if (reducedMotion) {
      setIndex(current =>
        ((current + direction - 1 + total) % total) + 1
      );
      return;
    }

    setAnimating(true);
    setIndex(current => current + direction);
  }

  // Start mouse dragging or touch swiping.
  function handlePointerDown(
    event: PointerEvent<HTMLDivElement>
  ) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      animating ||
      gesture.current
    ) {
      return;
    }

    if (event.pointerType === "mouse") {
      event.preventDefault();
    }

    gesture.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      width: event.currentTarget.clientWidth,
      offset: 0,
    };

    event.currentTarget.setPointerCapture(
      event.pointerId
    );

    setDragging(true);
  }

  // Move the testimonials with the pointer.
  function handlePointerMove(
    event: PointerEvent<HTMLDivElement>
  ) {
    const current = gesture.current;

    if (!current || current.pointerId !== event.pointerId) {
      return;
    }

    const deltaX = event.clientX - current.startX;
    const deltaY = event.clientY - current.startY;

    if (
      !current.axis &&
      Math.max(Math.abs(deltaX), Math.abs(deltaY)) > 6
    ) {
      current.axis =
        Math.abs(deltaX) >= Math.abs(deltaY)
          ? "horizontal"
          : "vertical";
    }

    if (current.axis !== "horizontal") return;

    current.offset = Math.max(
      -current.width,
      Math.min(current.width, deltaX)
    );

    setOffset(current.offset);
  }

  // Complete drag and snap to the selected slide.
  function handlePointerEnd(
    event: PointerEvent<HTMLDivElement>,
    cancelled = false
  ) {
    const current = gesture.current;

    if (!current || current.pointerId !== event.pointerId) {
      return;
    }

    gesture.current = null;
    setDragging(false);

    const threshold = Math.min(
      75,
      current.width * 0.2
    );

    const shouldMove =
      !cancelled &&
      Math.abs(current.offset) >= threshold;

    if (shouldMove) {
      move(current.offset < 0 ? 1 : -1);
    } else {
      if (current.offset !== 0 && !reducedMotion) {
        setAnimating(true);
      }

      setOffset(0);
    }

    if (
      event.currentTarget.hasPointerCapture(
        event.pointerId
      )
    ) {
      event.currentTarget.releasePointerCapture(
        event.pointerId
      );
    }

    if (event.pointerType === "mouse") {
      setHovered(
        event.currentTarget.matches(":hover")
      );
    }
  }

  const activeIndex =
    ((index - 1 + total) % total) + 1;

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Client testimonials"
      tabIndex={0}
      className="relative w-full min-w-0 overflow-hidden"
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => {
        if (
          !event.currentTarget.contains(
            event.relatedTarget
          )
        ) {
          setFocused(false);
        }
      }}
      onKeyDown={event => {
        if (dragging) return;

        if (event.key === "ArrowRight") {
          event.preventDefault();
          move(1);
        }

        if (event.key === "ArrowLeft") {
          event.preventDefault();
          move(-1);
        }
      }}
    >

      {/* Accessible auto-scroll control */}
      <div className="mb-2 flex justify-end">
        <button
          type="button"
          aria-pressed={enabled && !reducedMotion}
          disabled={!ready || reducedMotion}
          onClick={() => setEnabled(value => !value)}
          className="rounded-full bg-transparent px-2 py-1 text-xs text-muted hover:text-ink disabled:opacity-60"
        >
          {enabled && !reducedMotion
            ? "Pause auto-scroll"
            : "Resume auto-scroll"}
        </button>
      </div>

      {/* Draggable testimonial area */}
      <div
        className={`w-full min-w-0 select-none overflow-hidden ${
          dragging
            ? "cursor-grabbing"
            : "cursor-grab"
        }`}
        style={{
          touchAction: "pan-y pinch-zoom",
        }}
        onPointerEnter={event => {
          if (event.pointerType === "mouse") {
            setHovered(true);
          }
        }}
        onPointerLeave={event => {
          if (event.pointerType === "mouse") {
            setHovered(false);
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={event =>
          handlePointerEnd(event)
        }
        onPointerCancel={event =>
          handlePointerEnd(event, true)
        }
        onLostPointerCapture={event =>
          handlePointerEnd(event, true)
        }
      >

        {/* Sliding Track */}
        <div
          className="flex w-full items-stretch"
          style={{
            transform: `translate3d(calc(${
              -index * 100
            }% + ${offset}px), 0, 0)`,

            transition:
              animating && !dragging && !reducedMotion
                ? `transform ${TRANSITION_TIME}ms ease-in-out`
                : "none",
          }}
        >
          {slides.map((testimonial, position) => (
            <div
              key={`${testimonial.id}-${position}`}
              role="group"
              aria-roledescription="slide"
              aria-hidden={position !== index}
              className="w-full min-w-0 shrink-0 basis-full"
            >
              <ClientTestimonial
                quote={testimonial.quote}
                name={testimonial.name}
                details={testimonial.details}
                rating={5}
                placeholder
              />
            </div>
          ))}
        </div>

      </div>

      <span
        className="sr-only"
        aria-live={autoplay ? "off" : "polite"}
      >
        Testimonial {activeIndex} of {total}
      </span>

    </div>
  );
}
