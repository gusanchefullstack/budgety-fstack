"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import { PlayIcon } from "lucide-react";

// The product demo on the homepage: a thumbnail until it is clicked, so visitors who don't watch download only
// the image. The captions are drawn in the picture; the track carries them for assistive technology.
export function DemoVideo(): ReactNode {
  const [playing, setPlaying] = useState(false);
  const frame = "aspect-video w-full rounded-xl border bg-muted shadow-lg";

  if (playing)
    return (
      <video
        ref={(video) => video?.focus()}
        className={frame}
        src="/demo/budgety-demo.mp4"
        poster="/demo/budgety-demo.jpg"
        aria-label="Budgety demo"
        controls
        autoPlay
        playsInline
      >
        <track kind="captions" src="/demo/budgety-demo.vtt" srcLang="en" label="English" />
      </video>
    );

  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      className={`${frame} group relative block cursor-pointer overflow-hidden outline-none focus-visible:ring-3 focus-visible:ring-ring/50`}
    >
      <Image
        src="/demo/budgety-demo.jpg"
        alt=""
        fill
        priority
        sizes="(min-width: 1024px) 896px, 100vw"
        className="object-cover"
      />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex items-center gap-2 rounded-full bg-primary px-5 py-3 font-medium text-primary-foreground shadow-lg transition-transform group-hover:scale-105 motion-reduce:transition-none">
          <PlayIcon aria-hidden className="size-5 fill-current" />
          Watch the demo · 4:35
        </span>
      </span>
    </button>
  );
}
