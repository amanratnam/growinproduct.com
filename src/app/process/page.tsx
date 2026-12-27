import type { Metadata } from "next";
import World from "@/components/world/World";
import ProcessPage from "@/components/pages/ProcessPage";
import { CtaChapter } from "@/components/home/Chapters";
import { availability } from "@/lib/content";

export const metadata: Metadata = {
  title: "Process",
  description: "Five stages from first insight to shipped outcome: Discover, Define, Design, Deliver and Scale. Each one ends with something you can hold.",
};

export default function Page() {
  return (
    <main className="staged">
      <World show="process" />
      <ProcessPage />
      <CtaChapter availability={availability()} />
    </main>
  );
}
