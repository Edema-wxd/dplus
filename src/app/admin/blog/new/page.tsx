import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentStaffId } from "@/lib/blog/staff";
import PostEditor from "../_components/PostEditor";

export const metadata: Metadata = { title: "New post" };

export default async function NewPostPage() {
  if (!(await currentStaffId())) notFound();
  return <PostEditor post={null} />;
}
