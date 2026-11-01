import { createFileRoute } from "@tanstack/react-router";
import Game from "@/game/Game";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Chaco Canyon – Extreme 4x4 Simulator" },
      { name: "description", content: "Drive and tune 4x4s across canyon, sand, mud and slickrock with real suspension and drivetrain physics." },
      { property: "og:title", content: "Chaco Canyon – Extreme 4x4 Simulator" },
      { property: "og:description", content: "Open-world off-road sim: lift kits, lockers, low range and terrain that actually matters." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Game,
});
