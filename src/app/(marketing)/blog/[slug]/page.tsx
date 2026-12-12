import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { POSTS, getPost } from "@/content/blog";
import { Prose } from "@/components/marketing/prose";

export function generateStaticParams() {
  return POSTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const p = getPost((await params).slug);
  return p ? { title: p.title, description: p.summary, openGraph: { type: "article", title: p.title, description: p.summary } } : {};
}

export default async function PostPage({ params }: PageProps<"/blog/[slug]">) {
  const post = getPost((await params).slug);
  if (!post) notFound();
  return (
    <article className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <time className="text-sm text-fg-3" dateTime={post.date}>{post.date}</time>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight">{post.title}</h1>
      <Prose markdown={post.body} className="mt-8" />
    </article>
  );
}
