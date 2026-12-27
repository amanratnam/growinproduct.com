import Praise from "@/components/Praise";
import World from "@/components/world/World";
import { BuildChapter, CtaChapter, HeroChapter, ImpactChapter, ShipChapter, ToolsChapter } from "@/components/home/Chapters";
import { availability, cases, stages } from "@/lib/content";

/* One continuous shot. The canvas is fixed behind the page and the sections
   below are its script: scroll moves the camera, the light and the story. */
export default function Home() {
  return (
    <main className="staged">
      {/* runs before the first paint: hold the page back for its opening */}
      <script dangerouslySetInnerHTML={{ __html: "if(!location.hash&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.dataset.intro='wait'" }} />
      <World show="home" figures={cases.map((c) => c.metric.value.toUpperCase())} words={stages.map((s) => s.name.toUpperCase())} />
      <HeroChapter />
      <BuildChapter />
      <ToolsChapter />
      <ShipChapter />
      <ImpactChapter />
      <Praise />
      <CtaChapter availability={availability()} />
    </main>
  );
}
