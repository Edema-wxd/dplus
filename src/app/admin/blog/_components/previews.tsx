/* eslint-disable @next/next/no-img-element -- previews show whatever address staff paste */
"use client";

import { useRef, useState } from "react";
import { Check, Circle } from "lucide-react";
import { BLOG_PATH, SITE_HOST, SITE_NAME } from "@/lib/blog/config";
import { CHECK_GROUPS, type Check as CheckItem } from "@/lib/blog/seo";
import { useUpload } from "@/lib/use-upload";
import { AMBER, ERROR, inputClass } from "./fields";

/** How the post appears in Google: badge, breadcrumb URL, blue title, two lines of description. */
export function GooglePreview({ title, description, slug }: { title: string; description: string; slug: string }) {
  return (
    <div className="rounded-[3px] border border-[var(--paper-rule)] bg-white p-4 font-[arial,sans-serif]">
      <div className="flex items-center gap-2.5">
        <span className="flex size-7 items-center justify-center rounded-full bg-[#f1f3f4] text-[11px] font-bold text-[#1a1a1a]">
          {SITE_NAME.slice(0, 1)}
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[14px] text-[#202124]">{SITE_NAME}</span>
          <span className="block truncate text-[12px] text-[#4d5156]">
            https://{SITE_HOST} › blog › {slug || "…"}
          </span>
        </span>
      </div>
      <p className="mt-2 truncate text-[20px] leading-[1.3] text-[#1a0dab]">{title}</p>
      <p className="mt-1 line-clamp-2 text-[14px] leading-[1.58] text-[#4d5156]">
        {description || "No description yet. Search engines will pick a line from the post instead."}
      </p>
    </div>
  );
}

/** The shared-link card at 1.91:1: the social image, or the generated card drawn in outline. */
export function SocialPreview({
  image,
  title,
  description,
  category,
}: {
  image: string;
  title: string;
  description: string;
  category: string;
}) {
  return (
    <div className="overflow-hidden rounded-[3px] border border-[var(--paper-rule)] bg-white">
      <div className="aspect-[1.91/1] w-full bg-[var(--paper-raised)]">
        {image ? (
          <img src={image} alt="" className="size-full object-cover" />
        ) : (
          <div className="flex size-full">
            <div className="flex w-1/3 items-center justify-center border-r border-dashed border-[var(--paper-rule)] text-[11px] text-[var(--paper-soft)]">
              Logo
            </div>
            <div className="flex flex-1 flex-col justify-between bg-[#1a1a1a] p-3 text-[#f6f5f0]">
              <span className="text-[10px] text-[#f0c04a]">{category || "Blog"}</span>
              <span className="font-display line-clamp-3 text-[15px] leading-[1.05]">{title || "Title"}</span>
              <span className="text-[9px] text-[#bdbbb4]">Generated card</span>
            </div>
          </div>
        )}
      </div>
      <div className="border-t border-[var(--paper-rule)] px-3 py-2.5">
        <p className="text-[11px] uppercase tracking-wide text-[var(--paper-soft)]">{SITE_HOST}</p>
        <p className="mt-0.5 truncate text-[14px] font-semibold">{title || "Title"}</p>
        {description && <p className="line-clamp-1 text-[13px] text-[var(--paper-soft)]">{description}</p>}
      </div>
    </div>
  );
}

export function ChecklistSummary({ checks }: { checks: CheckItem[] }) {
  const passing = checks.filter((c) => c.pass).length;
  return (
    <span className="tabular shrink-0 text-[12.5px] text-[var(--paper-soft)]">
      {passing} of {checks.length} checks pass
    </span>
  );
}

export function Checklist({ checks }: { checks: CheckItem[] }) {
  const passing = checks.filter((c) => c.pass).length;
  return (
    <div className="space-y-5">
      <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--paper-rule)]" aria-hidden="true">
        <div className="h-full bg-[var(--pin-ink)]" style={{ width: `${(passing / checks.length) * 100}%` }} />
      </div>
      {CHECK_GROUPS.map((group) => (
        <div key={group}>
          <p className="mb-2 text-[13px] font-semibold">{group}</p>
          <ul className="space-y-2.5">
            {checks
              .filter((c) => c.group === group)
              .map((c) => (
                <li key={c.id} className="flex gap-2.5">
                  {c.pass ? (
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--pin-ink)]" />
                  ) : (
                    <Circle aria-hidden="true" className="mt-0.5 size-4 shrink-0" style={{ color: AMBER }} />
                  )}
                  <span className="min-w-0 text-[13.5px] leading-[1.4]">
                    <span className="sr-only">{c.pass ? "Passes: " : "Needs work: "}</span>
                    {c.label}
                    <span className="block break-words text-[12.5px] text-[var(--paper-soft)]">{c.detail}</span>
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** An image address: upload one, or paste an https address. */
export function ImageInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (url: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const { startUpload, isUploading } = useUpload("blogImage", { onUploadError: (e) => setError(e.message) });

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          id={id}
          className={`${inputClass} font-mono text-[13px]`}
          value={value}
          placeholder="https://"
          onChange={(e) => onChange(e.target.value.trim())}
        />
        <button
          type="button"
          disabled={isUploading}
          onClick={() => picker.current?.click()}
          className="btn shrink-0 rounded-[3px] border border-[var(--paper-rule)] bg-white px-3 text-[13px] hover:border-[var(--paper-soft)] disabled:opacity-50"
        >
          {isUploading ? "Uploading…" : "Upload"}
        </button>
        <input
          ref={picker}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setError("");
            if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return setError("Use a PNG, JPEG or WebP image.");
            if (file.size > 4 * 1024 * 1024) return setError("Use an image under 4 MB.");
            const done = await startUpload([file]);
            if (done?.[0]) onChange(done[0].url);
          }}
        />
      </div>
      {value && (
        <img src={value} alt="" className="max-h-32 rounded-[3px] border border-[var(--paper-rule)] object-contain" />
      )}
      {error && (
        <p role="alert" className="text-[12.5px]" style={{ color: ERROR }}>
          {error}
        </p>
      )}
    </div>
  );
}

export const blogPathFor = (slug: string) => `${BLOG_PATH}/${slug}`;
