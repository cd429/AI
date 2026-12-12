import type { Metadata } from "next";
import { brand } from "@/config/brand";
import { PageIntro, Prose } from "@/components/marketing/prose";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <>
      <PageIntro eyebrow="About" title={brand.mission} />
      <div className="mx-auto max-w-2xl px-4 pb-20 sm:px-6">
        <Prose markdown={`AI coding tools have made it possible for one person to build what used to take a team. But the knowledge that used to live in that team (which services the app depends on, why a table exists, how to restore it after a bad deploy) now often lives nowhere.

${brand.name} is an independent control plane for software you build with AI. It reads your repository, explains what is there with evidence, tracks how it changes, and keeps your AI context and recovery plan up to date, so you stay the owner of your software rather than a passenger.

We are an early-stage company building in public. ${brand.name} is currently a pre-launch prototype.

**What we believe**

- You should understand your own software, even if you didn't type every line.
- Findings must come with evidence. "Inferred" is labelled as inferred.
- Your code is yours. We don't run it, keep it, or send it to AI providers by default.`} />
      </div>
    </>
  );
}
