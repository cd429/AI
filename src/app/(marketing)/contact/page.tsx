import type { Metadata } from "next";
import { PageIntro } from "@/components/marketing/prose";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactPage({ searchParams }: PageProps<"/contact">) {
  const sp = await searchParams;
  const topic = typeof sp.topic === "string" && ["general", "sales", "support", "security", "privacy"].includes(sp.topic) ? sp.topic : "general";
  return (
    <>
      <PageIntro eyebrow="Contact" title="Get in touch">Questions, feedback or Enterprise enquiries. We read every message.</PageIntro>
      <div className="mx-auto max-w-xl px-4 pb-20 sm:px-6">
        <div className="rounded-2xl border border-border bg-surface p-7 shadow-[var(--shadow)]"><ContactForm topic={topic} /></div>
      </div>
    </>
  );
}
