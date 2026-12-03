"use client";

import Image from "next/image";
import { Star, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { typography } from "@/lib/typography";

const testimonials: { id: string; rating: number; quote: string; name: string; designation: string; location: string; avatar: string | null; sample: boolean }[] = [
  {
    id: "riya-mehta",
    rating: 5,
    name: "Riya Mehta",
    designation: "Interior Designer",
    location: "Mumbai",
    avatar: null,
    sample: true,
    quote:
      "DCOR HOME has become my go-to partner for custom curtains. The fabric quality, precise measurements, and elegant finishes always impress my clients.",
  },
  {
    id: "ananya-sharma",
    rating: 5,
    name: "Ananya Sharma",
    designation: "Homeowner",
    location: "Bengaluru",
    avatar: null,
    sample: true,
    quote:
      "The beautiful fabric collection and elegant curtain designs completely transformed our living room. The attention to detail made the entire experience wonderful.",
  },
  {
    id: "rahul-nair",
    rating: 5,
    name: "Rahul Nair",
    designation: "Architect",
    location: "Kochi",
    avatar: null,
    sample: true,
    quote:
      "DCOR HOME offers an impressive selection of fabrics, textures and colours. Their thoughtful approach makes choosing curtains for modern interiors much easier.",
  },
  {
    id: "priya-krishnan",
    rating: 5,
    name: "Priya Krishnan",
    designation: "Interior Consultant",
    location: "Chennai",
    avatar: null,
    sample: true,
    quote:
      "The variety of curtain fabrics and sophisticated finishes perfectly complement our interior projects. A wonderful collection for contemporary and classic spaces.",
  },
  {
    id: "vikram-rao",
    rating: 5,
    name: "Vikram Rao",
    designation: "Homeowner",
    location: "Mysuru",
    avatar: null,
    sample: true,
    quote:
      "We loved exploring the different colours and textures. The curtains bring a warm, comfortable and elegant atmosphere to our home.",
  },
  {
    id: "meera-iyer",
    rating: 5,
    name: "Meera Iyer",
    designation: "Homeowner",
    location: "Pune",
    avatar: null,
    sample: true,
    quote: "Seeing the fabrics in different shades helped us find a soft, neutral curtain that works beautifully with the afternoon light.",
  },
];

const count = testimonials.length;
const slides = [testimonials[count - 1], ...testimonials, testimonials[0]];
const wrap = (index: number) => (index + count - 1) % count + 1;
const slideDuration = 650;
const autoScrollKey = "dcorhome-testimonials-auto-scroll";
type Slide = { index: number; turn: number; moving: boolean; automatic: boolean };
type Settings = { enabled: boolean; reducedMotion: boolean };
type Gesture = { id: number; x: number; y: number; width: number; start: number; offset: number; axis?: "horizontal" | "vertical" };

export default function ClientTestimonialsSlider() {
  const track = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [slide, setSlide] = useState<Slide>({ index: 1, turn: 0, moving: false, automatic: false });
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const reducedMotion = settings?.reducedMotion ?? false;
  const autoScrollEnabled = (settings?.enabled ?? true) && !reducedMotion;
  const autoplay = !!settings && autoScrollEnabled && !hovered && !focused && !dragging;

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let enabled = true;
    try { enabled = localStorage.getItem(autoScrollKey) !== "off"; }
    catch { /* The control remains usable without storage. */ }
    setSettings({ enabled, reducedMotion: motion.matches });
    const update = () => setSettings(current => current && { ...current, reducedMotion: motion.matches });
    motion.addEventListener("change", update);
    return () => motion.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!autoplay) return;
    const timer = window.setTimeout(() => {
      if (!gesture.current) setSlide(current => current.moving ? current : {
        index: current.index + 1, turn: current.turn + 1, moving: true, automatic: true,
      });
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [autoplay, slide.turn]);

  function settle() {
    setSlide(current => current.moving ? { ...current, index: wrap(current.index), moving: false, automatic: false } : current);
  }

  function toggleAutoScroll() {
    if (!settings || reducedMotion) return;
    const enabled = !settings.enabled;
    setSettings({ ...settings, enabled });
    try { localStorage.setItem(autoScrollKey, enabled ? "on" : "off"); }
    catch { /* Keep the in-memory preference if storage is unavailable. */ }
    if (!enabled && slide.automatic && slide.moving && track.current?.clientWidth) {
      const element = track.current;
      const x = new DOMMatrixReadOnly(getComputedStyle(element).transform).m41;
      const index = wrap(Math.round(-x / element.clientWidth));
      setSlide({ ...slide, index, moving: false, automatic: false });
    }
  }

  useEffect(() => {
    if (!slide.moving) return;
    if (reducedMotion) {
      settle();
      return;
    }
    const timer = window.setTimeout(settle, slideDuration + 80);
    return () => window.clearTimeout(timer);
  }, [slide, reducedMotion]);

  function move(direction: number, snapBack = false) {
    setSlide(current => {
      if (current.moving || (!direction && !snapBack)) return current;
      const index = current.index + direction;
      return { index: reducedMotion ? wrap(index) : index, turn: current.turn + 1, moving: !reducedMotion, automatic: false };
    });
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || slide.moving || gesture.current) return;
    if (event.pointerType === "mouse") event.preventDefault();
    const { clientX: x, clientY: y, pointerId: id, currentTarget } = event;
    gesture.current = { id, x, y, width: currentTarget.clientWidth, start: event.timeStamp, offset: 0 };
    currentTarget.setPointerCapture(id);
    setDragging(true);
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    const x = event.clientX - current.x, y = event.clientY - current.y;
    if (!current.axis && Math.max(Math.abs(x), Math.abs(y)) >= 6) {
      current.axis = Math.abs(x) >= Math.abs(y) ? "horizontal" : "vertical";
    }
    if (current.axis !== "horizontal") return;
    if (event.buttons && !event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    current.offset = Math.max(-current.width, Math.min(current.width, x));
    setOffset(current.offset);
  }

  function end(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    gesture.current = null;
    setDragging(false);
    setOffset(0);
    const distance = Math.abs(current.offset);
    const flick = event.pointerType !== "mouse" && distance >= 32 && distance / Math.max(1, event.timeStamp - current.start) >= 0.45;
    const advance = !cancelled && distance > 0 && (distance >= current.width / 2 || flick);
    move(advance ? -Math.sign(current.offset) : 0, distance > 0);
  }

  const active = wrap(slide.index);

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Client testimonials"
      tabIndex={0}
      className="relative w-full min-w-0 overflow-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
      onFocusCapture={event => setFocused(event.target.matches(":focus-visible"))}
      onBlurCapture={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      onKeyDown={event => {
        if (gesture.current || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
        event.preventDefault();
        setFocused(true);
        move(event.key === "ArrowRight" ? 1 : -1);
      }}
    >
      <button
        type="button"
        role="switch"
        aria-checked={autoScrollEnabled}
        aria-label="Auto Scroll"
        className="absolute right-0 top-0 z-10 inline-flex items-center gap-1 rounded-full bg-cream px-1.5 py-1 text-[11px] leading-none text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink disabled:opacity-60 max-[360px]:text-[9px]"
        onClick={toggleAutoScroll}
        disabled={!settings || reducedMotion}
      >
        <span className="max-[360px]:max-w-7">Auto Scroll</span>
        <span aria-hidden="true" className={`relative h-3 w-5 shrink-0 rounded-full ${autoScrollEnabled ? "bg-ink" : "bg-[#bdc2b6]"}`}>
          <span className={`absolute top-0.5 size-2 rounded-full bg-paper ${autoScrollEnabled ? "right-0.5" : "left-0.5"}`} />
        </span>
      </button>
      <div
        className={`select-none ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
        style={{ touchAction: "pan-y pinch-zoom" }}
        onPointerEnter={event => { if (event.pointerType === "mouse") setHovered(true); }}
        onPointerLeave={event => { if (event.pointerType === "mouse") setHovered(false); }}
        onPointerDown={start}
        onPointerMove={drag}
        onPointerUp={event => end(event)}
        onPointerCancel={event => end(event, true)}
        onLostPointerCapture={event => { if (!event.buttons) end(event, true); }}
      >
      <div
        ref={track}
        className="flex items-stretch"
        style={{
          transform: `translateX(calc(${-slide.index * 100}% + ${offset}px))`,
          transition: slide.moving && !dragging && !reducedMotion ? `transform ${slideDuration}ms ease-in-out` : "none",
        }}
        onTransitionEnd={event => {
          if (event.target === event.currentTarget && event.propertyName === "transform") settle();
        }}
      >
        {slides.map((testimonial, index) => (
          <div
            key={`${testimonial.id}:${index}`}
            role="group"
            aria-roledescription="slide"
            aria-label={`${wrap(index)} of ${count}`}
            aria-hidden={index !== active}
            className="w-full min-w-0 shrink-0 basis-full"
            style={{
              opacity: index === slide.index || dragging ? 1 : 0.82,
              transition: slide.moving && !reducedMotion ? "opacity 450ms ease-out" : "none",
            }}
          >
            <figure className="m-0 text-left">
              <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 pr-20 max-[360px]:gap-x-1 max-[360px]:pr-14">
                <div role="img" aria-label={`${testimonial.rating} out of 5 stars`} className="flex gap-1 text-bronze">
                  {[1, 2, 3, 4, 5].map(star => (
                    <Star key={star} aria-hidden="true" className={`size-4 md:size-5 ${star <= testimonial.rating ? "fill-current" : ""}`} />
                  ))}
                </div>
                {testimonial.sample && <span className="text-xs text-muted">Sample testimonial</span>}
              </div>
              <blockquote className="m-0">
                <p className={`m-0 ${typography.body} text-ink md:text-lg`}>{testimonial.quote}</p>
              </blockquote>
              <figcaption className="mt-6 flex items-center gap-3 md:mt-8 md:gap-4">
                <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-sand text-muted md:size-14">
                  {testimonial.avatar ? (
                    <Image src={testimonial.avatar} alt="" width={56} height={56} draggable={false} className="size-full object-cover" />
                  ) : (
                    <UserRound aria-hidden="true" className="size-6 md:size-7" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="m-0 font-bold text-ink">{testimonial.name}</p>
                  <p className="mb-0 mt-0.5 text-sm text-muted">{testimonial.designation}, {testimonial.location}</p>
                </div>
              </figcaption>
            </figure>
          </div>
        ))}
      </div>
      </div>
      <span className="sr-only" aria-live={autoplay ? "off" : "polite"}>
        {testimonials[active - 1].name}, testimonial {active} of {count}
      </span>
    </div>
  );
}
