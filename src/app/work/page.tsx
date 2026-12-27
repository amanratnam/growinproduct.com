import type { Metadata } from "next";
import World from "@/components/world/World";
import WorkPage from "@/components/pages/WorkPage";
import { CtaChapter } from "@/components/home/Chapters";
import { availability } from "@/lib/content";

export const metadata: Metadata = {
  title: "Work",
  description: "Case studies in healthcare SaaS, logistics, B2B analytics and customer support AI. Clients anonymised, numbers real.",
};

export default function Page() {
  return (
    <main className="staged">
      <World show="work" />
      <WorkPage />
      <CtaChapter availability={availability()} />
    </main>
  );
}
