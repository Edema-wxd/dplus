import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPostById } from "@/lib/blog/posts";
import { currentStaffId } from "@/lib/blog/staff";
import PostEditor from "../_components/PostEditor";

export const metadata: Metadata = { title: "Edit post" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ flash?: string }>;
};

export default async function EditPostPage({ params, searchParams }: Props) {
  if (!(await currentStaffId())) notFound();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const post = await getPostById(Number(id));
  if (!post) notFound();
  const { flash } = await searchParams;
  // Keyed by id so moving between posts starts the editor afresh.
  return <PostEditor key={post.id} post={post} flash={flash} />;
}
