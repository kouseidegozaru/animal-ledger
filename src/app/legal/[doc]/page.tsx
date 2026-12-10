import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LEGAL_DOCS, SITE_NAME } from "@/lib/site";
import type { LegalSlug } from "@/lib/site";
import { LEGAL_CONTENT } from "../docs";

export const dynamicParams = false;

export function generateStaticParams() {
  return LEGAL_DOCS.map((d) => ({ doc: d.slug }));
}

function find(slug: string) {
  return LEGAL_DOCS.some((d) => d.slug === slug) ? LEGAL_CONTENT[slug as LegalSlug] : null;
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const doc = find((await params).doc);
  if (!doc) return {};
  return {
    title: doc.title,
    description: doc.description,
    alternates: { canonical: `/legal/${(await params).doc}` },
  };
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc: slug } = await params;
  const doc = find(slug);
  if (!doc) notFound();
  return (
    <main className="public-main legal">
      <p className="muted"><Link href="/">← {SITE_NAME}</Link></p>
      <h1>{doc.title}</h1>
      <p className="muted">最終改定日: {doc.revised}</p>
      {doc.body}
    </main>
  );
}
