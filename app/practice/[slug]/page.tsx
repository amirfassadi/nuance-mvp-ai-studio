import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PracticeRoom } from "@/components/practice-room";
import { scores } from "@/lib/catalog";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const score = scores.find((item) => item.slug === slug);
  if (!score) return {};
  return {
    title: `${score.title} — Practice`,
    description: `Practice availability for ${score.title} in the NUANCE library.`,
  };
}

export default async function PiecePracticePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ arrangement?: string }>;
}) {
  const [{ slug }, { arrangement = "" }] = await Promise.all([params, searchParams]);
  const score = scores.find((item) => item.slug === slug);
  if (!score) notFound();
  return <PracticeRoom pieceSlug={slug} requestedArrangementId={arrangement} />;
}
