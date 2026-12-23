import { About } from "@/components/about";
import { DeskHero } from "@/components/desk-hero";
import { Behind, Entry } from "@/components/entry";
import { Nav } from "@/components/nav";
import { ScrollProgress, SmoothScroll } from "@/components/smooth-scroll";

export default function Home() {
  return (
    <Entry>
      <SmoothScroll />
      <ScrollProgress />
      <Nav />
      <main>
        <DeskHero />
        <Behind>
          <About />
        </Behind>
      </main>
    </Entry>
  );
}
