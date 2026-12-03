'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FocusEvent, type PointerEvent } from 'react';
import Container from '@/components/ui/Container';
import styles from './HomeFabricCollection.module.css';

const fabrics = [
  {
    name: 'Sheer Fabric',
    image: '/images/home/category-sheer.webp',
    alt: 'Soft ivory sheer curtains filtering natural window light',
    description: 'Bring soft natural light into your home with sheer curtain fabrics. Explore colours, textures and designs that make windows feel elegant and rooms welcoming.',
    label: 'Explore Sheer',
    href: '/collections?category=sheer',
  },
  {
    name: 'Linen Fabric',
    image: '/images/home/category-linen.webp',
    alt: 'Natural beige linen folds with a visible weave',
    description: 'Give your windows a fresh, natural look with linen curtain fabrics. Discover relaxed textures and colours for modern and traditional interiors.',
    label: 'Explore Linen',
    href: '/collections?category=linen',
  },
  {
    name: 'Silk Fabric',
    image: '/images/home/category-silk.webp',
    alt: 'Deep burgundy silk with flowing folds and a soft sheen',
    description: 'Add a touch of elegance with silk curtain fabric. Its soft sheen and graceful drape bring a refined finish to your windows.',
    label: 'Explore Silk',
    href: '/collections?category=silk',
  },
  {
    name: 'Textured Fabric',
    image: '/images/home/category-textured.webp',
    alt: 'Close-up of taupe fabric with a detailed woven texture',
    description: 'Bring depth and character to your interiors with distinctive weaves, subtle patterns and colours for curtains and soft furnishings.',
    label: 'Explore Textured',
    href: '/collections?category=textured',
  },
  {
    name: 'Velvet Fabric',
    image: '/images/home/category-velvet.webp',
    alt: 'Deep emerald green velvet with plush folds',
    description: 'Discover the rich colour and plush texture of velvet. Explore a statement fabric that brings warmth and depth to your space.',
    label: 'Explore Velvet',
    href: '/collections?category=velvet',
  },
  {
    name: 'Other Curtain Fabrics',
    image: '/images/7.png',
    imagePosition: '50% 0%',
    alt: 'DCOR HOME other curtain fabrics poster with layered colours and patterns',
    description: 'Find more ways to style your windows with our range of curtain fabrics. Explore patterns, colours and finishes for your home or commercial space.',
    label: 'Explore More',
    href: '/collections',
  },
];

const imageSizes = '(max-width: 639px) calc(100vw - 104px), (max-width: 1023px) calc(50vw - 78px), (max-width: 1635px) calc(25vw - 48.5px), 361px';

const arrowClass = 'grid size-11 place-items-center rounded-full border border-[#dfd4c1] bg-[#faf7f0] text-[#23382e] shadow-sm transition-colors hover:bg-[#eee5d6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-40 disabled:hover:bg-[#faf7f0]';
const limit = (list: HTMLUListElement) => Math.max(0, list.scrollWidth - list.clientWidth);
const cardOffset = (list: HTMLUListElement, card: Element) =>
  Math.min(limit(list), card.getBoundingClientRect().left - list.firstElementChild!.getBoundingClientRect().left);
const positions = (list: HTMLUListElement) => Array.from(list.children, child => cardOffset(list, child));
type Drag = { id: number; startX: number; left: number; moved: boolean };

export default function HomeFabricCollection() {
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const target = useRef<number | null>(null);
  const gesture = useRef<Drag | null>(null);
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [edges, setEdges] = useState({ start: true, end: true });

  function syncEdges(list: HTMLUListElement, position = list.scrollLeft) {
    const start = position <= 1;
    const end = position >= limit(list) - 1;
    setEdges(previous => previous.start === start && previous.end === end ? previous : { start, end });
  }

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const resize = () => {
      target.current = null;
      syncEdges(list);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(list);
    resize();
    return () => observer.disconnect();
  }, []);

  function scrollToCard(list: HTMLUListElement, left: number, instant = false) {
    target.current = Math.abs(left - list.scrollLeft) <= 1 ? null : left;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ left, behavior: instant || reduceMotion ? 'instant' : 'smooth' });
    syncEdges(list, left);
  }

  function navigate(direction: -1 | 1) {
    const list = listRef.current;
    if (!list || gesture.current) return;
    const stops = positions(list);
    const start = target.current ?? list.scrollLeft;
    const next = direction === 1
      ? stops.find(stop => stop > start + 1)
      : stops.findLast(stop => stop < start - 1);
    if (next !== undefined) scrollToCard(list, next);
  }

  function revealFocusedCard({ currentTarget: list, target: link }: FocusEvent<HTMLUListElement>) {
    const card = link.closest('li');
    if (!card || !link.matches(':focus-visible')) return;
    const viewport = list.getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    if (bounds.left < viewport.left || bounds.right > viewport.right) {
      scrollToCard(list, cardOffset(list, card), true);
    }
  }

  function startDrag(event: PointerEvent<HTMLUListElement>) {
    target.current = null;
    dragged.current = false;
    if (event.pointerType !== 'mouse' || event.button !== 0 || !event.isPrimary) return;
    gesture.current = { id: event.pointerId, startX: event.clientX, left: event.currentTarget.scrollLeft, moved: false };
  }

  function drag(event: PointerEvent<HTMLUListElement>) {
    const held = gesture.current;
    if (!held || held.id !== event.pointerId) return;
    const list = event.currentTarget;
    const distance = event.clientX - held.startX;
    if (!held.moved && Math.abs(distance) < 6) return;
    if (!held.moved) {
      held.moved = true;
      dragged.current = true;
      list.style.scrollSnapType = 'none';
      setDragging(true);
    }
    if (event.buttons && !list.hasPointerCapture(event.pointerId)) list.setPointerCapture(event.pointerId);
    list.scrollTo({ left: held.left - distance, behavior: 'instant' });
  }

  function stopDrag(event: PointerEvent<HTMLUListElement>) {
    const held = gesture.current;
    if (!held || held.id !== event.pointerId) return;
    gesture.current = null;
    if (!held.moved) return;
    const list = event.currentTarget;
    const left = list.scrollLeft;
    const stop = positions(list).reduce((closest, position) =>
      Math.abs(position - left) < Math.abs(closest - left) ? position : closest, 0);
    list.style.removeProperty('scroll-snap-type');
    setDragging(false);
    scrollToCard(list, stop);
  }

  return (
    <section className={styles.section} aria-labelledby="home-fabric-collections">
      <Container className={styles.container}>
        <h2 id="home-fabric-collections" className={styles.heading}>
          Our Curtain Fabric Collections
        </h2>
        <div className="home-fabric-rail" data-home-fabric-carousel="">
          <style>{`
            .home-fabric-rail {
              display: grid;
              grid-template-columns: 44px minmax(0, 1fr) 44px;
              align-items: center;
              gap: 8px;
            }
            .home-fabric-viewport {
              min-width: 0;
              overflow: hidden;
            }
            .home-fabric-viewport > .home-fabric-track {
              --visible-cards: 4;
              --visible-gaps: 3;
              display: flex;
              position: relative;
              min-width: 0;
              padding: 8px 0;
              scroll-padding-inline: 0;
              scrollbar-width: none;
              -ms-overflow-style: none;
              cursor: grab;
              user-select: none;
            }
            .home-fabric-track > li {
              flex: 0 0 calc((100% - var(--visible-gaps) * var(--card-gap)) / var(--visible-cards));
            }
            .home-fabric-viewport > .home-fabric-track::-webkit-scrollbar { display: none; }
            .home-fabric-track[data-dragging] { cursor: grabbing; }
            .home-fabric-viewport > .home-fabric-track:focus-visible { outline-offset: -2px; }
            @media (max-width: 1023px) {
              .home-fabric-viewport > .home-fabric-track {
                --visible-cards: 2;
                --visible-gaps: 1;
              }
            }
            @media (max-width: 639px) {
              .home-fabric-rail { margin-inline: -14px; gap: 4px; }
              .home-fabric-viewport > .home-fabric-track {
                --visible-cards: 1;
                --visible-gaps: 0;
              }
            }
          `}</style>
          <button type="button" aria-label="Previous fabric category" aria-controls={listId} className={arrowClass} disabled={edges.start} onClick={() => navigate(-1)}>
            <ChevronLeft size={21} aria-hidden="true" />
          </button>
          <div className="home-fabric-viewport">
          <ul
            ref={listRef}
            id={listId}
            className={`${styles.cards} home-fabric-track`}
            aria-label="Curtain fabric categories"
            role="list"
            tabIndex={0}
            data-dragging={dragging || undefined}
            onFocus={revealFocusedCard}
            onScroll={event => {
              const list = event.currentTarget;
              if (target.current !== null && Math.abs(list.scrollLeft - target.current) <= 1) target.current = null;
              syncEdges(list, target.current ?? list.scrollLeft);
            }}
            onKeyDown={event => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              event.preventDefault();
              navigate(event.key === 'ArrowRight' ? 1 : -1);
            }}
            onWheel={() => { target.current = null; }}
            onPointerDown={startDrag}
            onPointerMove={drag}
            onPointerUp={stopDrag}
            onPointerCancel={stopDrag}
            onPointerLeave={event => { if (!gesture.current?.moved) stopDrag(event); }}
            onLostPointerCapture={event => { if (!event.buttons) stopDrag(event); }}
            onDragStart={event => event.preventDefault()}
            onClickCapture={event => {
              if (!dragged.current || event.detail === 0) return;
              event.preventDefault();
              event.stopPropagation();
            }}
          >
          {fabrics.map(fabric => (
            <li key={fabric.href} className={styles.card}>
              <div className="relative aspect-[4/3] overflow-hidden bg-[#e7ddcd]">
                <Image
                  className={styles.image}
                  src={fabric.image}
                  alt={fabric.alt}
                  fill
                  sizes={imageSizes}
                  draggable={false}
                  style={{ objectPosition: fabric.imagePosition }}
                />
                {fabric.image.startsWith('/images/home/category-') && (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col items-start justify-between bg-gradient-to-t from-black/60 via-transparent to-black/30 p-3 text-white">
                    <Image src="/branding/dcorhome-logo.png" alt="" width={94} height={18} draggable={false} className="h-auto w-[94px] brightness-0 invert" />
                    <span className="font-serif text-[22px] leading-tight drop-shadow-sm">{fabric.name}</span>
                  </div>
                )}
              </div>
              <div className="flex flex-1 flex-col p-5">
                <h3 className="m-0 font-serif text-[20px] leading-tight font-semibold">{fabric.name}</h3>
                <p className={styles.description}>{fabric.description}</p>
                <div className={styles.actions}>
                  <Link
                    className={styles.explore}
                    href={fabric.href}
                    aria-label={fabric.href === '/collections' ? 'Explore More Curtain Fabrics' : undefined}
                  >
                    {fabric.label}
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </li>
          ))}
          </ul>
          </div>
          <button type="button" aria-label="Next fabric category" aria-controls={listId} className={arrowClass} disabled={edges.end} onClick={() => navigate(1)}>
            <ChevronRight size={21} aria-hidden="true" />
          </button>
        </div>
      </Container>
    </section>
  );
}
