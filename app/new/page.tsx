"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type Fragrance = {
  id: string;
  brand: string | null;
  name: string | null;
  image_url: string | null;
  image_url_transparent: string | null;
  created_at: string | null;
  accords: unknown;
};

function normalizeAccords(value: unknown): string[] {
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return [];
    if (text.startsWith("[") || text.startsWith("{")) {
      try {
        return normalizeAccords(JSON.parse(text));
      } catch {
        return [];
      }
    }
    return text.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 3);
  }

  if (Array.isArray(value)) {
    const names = value.flatMap((item: unknown) => {
      if (typeof item === "string") return [item.trim()];
      if (item && typeof item === "object") {
        const record = item as Record<string, unknown>;
        const name = [record.name, record.accord, record.label, record.accord_name]
          .find((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);
        return name ? [name.trim()] : [];
      }
      return [];
    });
    return Array.from(new Set(names.filter(Boolean))).slice(0, 3);
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const name = [record.name, record.accord, record.label, record.accord_name]
      .find((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);
    if (name) return [name.trim()];
    return Object.entries(record)
      .filter(([, weight]) => typeof weight === "number" && Number.isFinite(weight))
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .map(([name]) => name.trim()).filter(Boolean).slice(0, 3);
  }
  return [];
}

export default function WhatsNewPage() {
  const [fragrances, setFragrances] = useState<Fragrance[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadNewFragrances() {
      setLoading(true);

      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);
      const thirtyDaysAgo = cutoff.toISOString();
      const columns = "id, brand, name, image_url, image_url_transparent, created_at, accords";

      try {
        const recent: Fragrance[] = [];
        const pageSize = 100;

        // Fetch every fragrance added in the last 30 days, in batches.
        for (let offset = 0; ; ) {
          const { data, error } = await supabase
            .from("fragrances")
            .select(columns)
            .gte("created_at", thirtyDaysAgo)
            .order("created_at", { ascending: false, nullsFirst: false })
            .order("id", { ascending: true })
            .range(offset, offset + pageSize - 1);

          if (error) throw error;
          if (!data || data.length === 0) break;
          recent.push(...data);
          offset += data.length;
        }

        if (recent.length >= 28) {
          setFragrances(recent);
        } else {
          const { data, error } = await supabase
            .from("fragrances")
            .select(columns)
            .order("created_at", { ascending: false, nullsFirst: false })
            .order("id", { ascending: true })
            .limit(28);

          if (error) throw error;
          setFragrances(data || []);
        }
      } catch (error) {
        console.error("Error loading new fragrances:", error);
        setFragrances([]);
      }

      setLoading(false);
    }

    loadNewFragrances();
  }, []);

  return (
    <main className="min-h-screen bg-[#fdfcf9] px-4 py-10">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 text-center">
          <Link
            href="/"
            className="mb-5 inline-block rounded-full border border-[#d9c39a] bg-white px-4 py-2 text-sm text-[#182A39] shadow-sm hover:shadow-md"
          >
            ← Back Home
          </Link>

          <h1 className="text-3xl font-semibold tracking-wide text-[#182A39]">
            See What&apos;s New
          </h1>

          <p className="mt-3 text-[#182A39]/75">
            {loading
              ? "Explore our newest fragrances."
              : fragrances.length > 28
                ? `Explore all ${fragrances.length} fragrances added in the last 30 days.`
                : fragrances.length === 28
                  ? "Explore our 28 most recently added fragrances."
                  : "Explore our most recently added fragrances."}
          </p>
        </div>

        {loading ? (
          <div className="text-center text-[#182A39]/70">Loading new fragrances...</div>
        ) : fragrances.length === 0 ? (
          <div className="rounded-3xl border border-[#ead9b8] bg-white/90 p-8 text-center shadow-sm">
            <p className="text-[#182A39]">
              No fragrances have been added yet.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {fragrances.map((fragrance) => {
              const image =
                fragrance.image_url_transparent || fragrance.image_url || "";

              const accords = normalizeAccords(fragrance.accords);

              return (
                <Link
  key={fragrance.id}
  href={`/fragrance/${fragrance.id}`}
  target="_blank"
  rel="noopener noreferrer"
  className="group rounded-3xl border border-[#ead9b8] bg-white/95 p-4 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_0_25px_rgba(217,195,154,0.55)]"
>
                  <div className="flex h-56 items-center justify-center rounded-2xl bg-[#fff8ee] p-4">
                    {image ? (
                      <Image
                        src={image}
                        alt={`${fragrance.brand || ""} ${fragrance.name || ""}`}
                        width={220}
                        height={220}
                        className="max-h-full w-auto object-contain transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="text-sm text-[#182A39]/50">No image</div>
                    )}
                  </div>

                  <div className="mt-4 text-center">
                    <div className="text-sm uppercase tracking-wide text-[#b99254]">
                      {fragrance.brand || "Unknown Brand"}
                    </div>
                    <div className="mt-1 text-base font-semibold text-[#182A39]">
                      {fragrance.name || "Unnamed Fragrance"}
                    </div>
                    {accords.length > 0 && (
                      <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                        {accords.map((accord, index) => (
                          <span
                            key={`${accord}-${index}`}
                            className="rounded-full border border-[#ead9b8] bg-[#fff8ee] px-2.5 py-1 text-xs capitalize text-[#182A39]/80"
                          >
                            {accord}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
