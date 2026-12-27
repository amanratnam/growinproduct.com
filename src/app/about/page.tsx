import type { Metadata } from "next";
import World from "@/components/world/World";
import AboutPage from "@/components/pages/AboutPage";
import { CtaChapter } from "@/components/home/Chapters";
import { availability } from "@/lib/content";

export const metadata: Metadata = {
  title: "About",
  description: "One senior product operator, not an agency bench. A decade of turning fuzzy business problems into shipped, measurable product.",
};

export default function Page() {
  return (
    <main className="staged">
      <World show="about" />
      <AboutPage />
      <CtaChapter availability={availability()} />
    </main>
  );
}
