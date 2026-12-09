import type { Caption } from "./video-details";
export function parseSubtitles(text: string): Caption[] {
  const time = (v: string) => {
    const parts = v.trim().replace(",", ".").split(":").map(Number);
    if (
      parts.some((x) => !Number.isFinite(x)) ||
      parts.length < 2 ||
      parts.length > 3
    )
      throw Error("Неверное время субтитров.");
    return parts.reduce((a, b) => a * 60 + b, 0);
  };
  if (text.length > 400000) throw Error("Субтитры слишком большие.");
  const blocks = text
    .replace(/^\uFEFF/, "")
    .replace(/\r/g, "")
    .split(/\n\s*\n/);
  const result: Caption[] = [];
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (!lines.length || /^(WEBVTT|NOTE|STYLE|REGION)/.test(lines[0])) continue;
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) {
      if (block.trim())
        throw Error("Используйте формат SRT или WebVTT с временем показа.");
      continue;
    }
    const [left, right] = lines[i].split("-->");
    const start = time(left),
      end = time(right.trim().split(/\s/)[0]);
    const body = lines
      .slice(i + 1)
      .join("\n")
      .replace(/<[^>]*>/g, "")
      .trim();
    if (start < 0 || end <= start || end > 86400 || !body || body.length > 500)
      throw Error("Проверьте время и текст субтитров.");
    result.push({ start, end, text: body });
  }
  if (!result.length || result.length > 1500)
    throw Error("Нужно от 1 до 1500 строк субтитров.");
  return result.sort((a, b) => a.start - b.start);
}
