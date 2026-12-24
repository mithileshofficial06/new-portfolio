import { AboutCrowd } from "@/components/about-crowd";
import { Contact } from "@/components/contact-fine";
import { DeskHero } from "@/components/desk-hero";
import { Behind, Entry } from "@/components/entry";
import { MarbleMachine } from "@/components/marble-machine";
import { Nav } from "@/components/nav";
import { ProjectRing } from "@/components/project-ring";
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
          <AboutCrowd />
          <ProjectRing />
          <MarbleMachine />
          <Contact />
        </Behind>
      </main>
    </Entry>
  );
}
