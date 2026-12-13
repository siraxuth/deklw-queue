import {
  AppError,
  assertVideo,
  type Video,
  type Rules,
  type RoomState,
} from "./domain";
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
  maxMinutes?: number;
  notice?: string;
  region?: string;
  source?: "popular" | "search";
};

export function rankMusic(
  videos: Video[],
  rules: Rules,
  bans: RoomState["bans"],
): Discovery["items"] {
  return videos
    .map((video) => {
      let blocked: string | undefined;
      try {
        assertVideo(video, rules);
        if (bans[video.id]?.remaining === 0)
          throw new AppError("เพลงนี้ถูก blacklist");
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        blocked = error.message;
      }
      return { video, blocked };
    })
    .sort((a, b) => Number(Boolean(a.blocked)) - Number(Boolean(b.blocked)));
}
