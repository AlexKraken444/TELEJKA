import { createContext, useContext, Fragment, type ReactNode } from "react";
export function safeLink(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
type OpenMention = (name: string) => void;
export const MentionContext = createContext<OpenMention | undefined>(undefined);
function mentions(s: string, open?: OpenMention) {
  return s
    .split(/((?<![\p{L}\p{N}_@])@(?:\[[^\]\n]{1,60}\]|(?:[\p{L}\p{N}_-]|\.(?=[\p{L}\p{N}_-])){1,60}))/gu)
    .map((part, i) => {
      if (!(i % 2)) return part;
      const name = (part.startsWith("@[") ? part.slice(2, -1) : part.slice(1)).normalize("NFKC").replaceAll(" ","").toLocaleLowerCase("ru");
      return open ? (
        <button
          className="profile-mention"
          key={i}
          type="button"
          aria-label={"Открыть профиль " + name}
          onClick={(e) => {
            e.stopPropagation();
            open(name);
          }}
        >
          @{name}
        </button>
      ) : (
        <strong key={i} style={{ color: "var(--accent)", fontWeight: 650 }}>
          @{name}
        </strong>
      );
    });
}
export function RichText({ text }: { text: string }) {
  return <>{render(text, 0, useContext(MentionContext))}</>;
}
function render(text: string, depth = 0, open?: OpenMention): ReactNode {
  if (depth > 4) return text;
  const re =
    /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
  const nodes: ReactNode[] = [];
  let from = 0;
  for (const m of text.matchAll(re)) {
    nodes.push(mentions(text.slice(from, m.index), open));
    const href = m[4] ? safeLink(m[4]) : null;
    nodes.push(
      <Fragment key={m.index}>
        {m[1] ? (
          <strong>{render(m[1], depth + 1, open)}</strong>
        ) : m[2] ? (
          <em>{render(m[2], depth + 1, open)}</em>
        ) : href ? (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow">
            {render(m[3], depth + 1)}
          </a>
        ) : (
          m[0]
        )}
      </Fragment>,
    );
    from = m.index! + m[0].length;
  }
  nodes.push(mentions(text.slice(from), open));
  return nodes;
}
