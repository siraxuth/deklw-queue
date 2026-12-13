import type { Video } from "./domain";
export const musicGenres = [
  { value: "all", label: "ทุกแนว", query: "" },
  { value: "thai", label: "เพลงไทย", query: "เพลงไทย" },
  { value: "pop", label: "ป๊อป", query: "pop music" },
  { value: "rock", label: "ร็อก", query: "rock music" },
  { value: "hiphop", label: "ฮิปฮอป", query: "hip hop music" },
  { value: "jazz", label: "แจ๊ส", query: "jazz music" },
  { value: "classical", label: "คลาสสิก", query: "classical music" },
  { value: "lofi", label: "Lofi", query: "lofi music" },
  { value: "instrumental", label: "บรรเลง", query: "instrumental music" },
] as const;
export type Discovery = {
  configured: boolean;
  items: { video: Video; blocked?: string }[];
  updatedAt?: string;
  region?: string;
  source?: "popular" | "search";
};
