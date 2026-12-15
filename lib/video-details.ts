import { z } from "zod";
export const VIDEO_CATEGORIES = [
  "Другое",
  "Музыка",
  "Игры",
  "Обучение",
  "Обзоры",
  "Развлечения",
  "Новости",
  "Технологии",
] as const;
export const videoDetailsSchema = z.object({
  category: z.enum(VIDEO_CATEGORIES),
  segments: z
    .array(
      z
        .object({
          start: z.number().min(0).max(86400),
          end: z.number().min(0).max(86400),
          text: z.string().max(500),
        })
        .refine((s) => s.end > s.start),
    )
    .max(1500),
  summary: z.string().max(6000).default(""),
  language: z.string().max(30).default(""),
  subtitleTracks: z
    .array(
      z.object({
        language: z.string().trim().min(2).max(30),
        label: z.string().trim().min(1).max(60),
        segments: z
          .array(
            z
              .object({
                start: z.number().min(0).max(86400),
                end: z.number().min(0).max(86400),
                text: z.string().max(500),
              })
              .refine((s) => s.end > s.start),
          )
          .max(1500),
      }),
    )
    .max(8)
    .optional(),
  audioTracks: z
    .array(
      z.object({
        language: z.string().trim().min(2).max(30),
        label: z.string().trim().min(1).max(60),
        uploadId: z.uuid(),
      }),
    )
    .max(8)
    .optional(),
});
export type VideoDetails = z.infer<typeof videoDetailsSchema>;
export type Caption = VideoDetails["segments"][number];
// Ignore spurious transcription credits only on the automatic track.
export function cleanAutomaticCaptions(details: VideoDetails): VideoDetails {
  const segments = normalizeSegments(details.segments);
  return {...details, segments, summary: segments.length && !/dima[\s_-]*torzok/i.test(details.summary) ? details.summary : ""};
}
export function normalizeSegments(input: unknown): Caption[] {
  if (!Array.isArray(input)) return [];
  return input
    .flatMap((s) => {
      if (
        !s ||
        typeof s.text !== "string" ||
        !Number.isFinite(s.start) ||
        !Number.isFinite(s.end) ||
        s.start < 0 ||
        s.end <= s.start ||
        s.end > 86400 ||
        s.no_speech_prob > 0.8
      )
        return [];
      return [
        { start: s.start, end: s.end, text: s.text.trim().slice(0, 500) },
      ];
    })
    .map(s => ({...s, text:s.text.replace(/(?:субтитры\s+(?:создавал|создал|сделал|подготовил)\s*[:—-]?\s*dima[\s_-]*torzok[.!…\s]*)+$/iu,"").trim()}))
    .filter(s => s.text && !/^(?:субтитры\s+(?:создавал|создал|сделал|подготовил)|dima[\s_-]*torzok)[.!…:\s]*$/iu.test(s.text))
    .sort((a, b) => a.start - b.start)
    .slice(0, 1500);
}
