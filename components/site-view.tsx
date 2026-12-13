import "./site-view.css";
import type { CSSProperties } from "react";
import { TelejkaPlayer } from "./telejka-player";
import type { Site } from "@/lib/sites";
export function SiteView({
  doc,
  editing = false,
}: {
  doc: Site;
  editing?: boolean;
}) {
  return (
    <div
      style={{
        background: doc.bg,
        color: doc.ink,
        minHeight: "100dvh",
        padding: "8% 7%",
        overflowWrap: "anywhere",
        fontFamily: "system-ui",
      }}
    >
      <div style={{ maxWidth: 960, margin: "auto" }}>
        {doc.blocks.map((b, i) => (
          <div
            key={i}
            style={{
              textAlign: b.align,
              marginBottom: 24,
              whiteSpace: "pre-wrap",
            }}
          >
            {b.kind === "title" ? (
              <h2
                style={{
                  fontSize: "clamp(28px,4vw,60px)",
                  lineHeight: 1.12,
                  letterSpacing: "-.04em",
                  color: "inherit",
                }}
              >
                {b.text}
              </h2>
            ) : b.kind === "image" ? (
              (b.imageId || b.url) && (
                <img
                  referrerPolicy="no-referrer"
                  src={
                    b.imageId
                      ? "/api/sites/" +
                        (editing ? "" : "public/") +
                        "image/" +
                        b.imageId
                      : b.url
                  }
                  alt={b.text}
                  style={{
                    display: "inline-block",
                    width: b.width ? b.width + "%" : "auto",
                    height: "auto",
                    maxWidth: "100%",
                    borderRadius: 18,
                  }}
                />
              )
            ) : b.kind === "audio" || b.kind === "video" ? (
              b.mediaId && (
                <div
                  className="site-player"
                  data-custom-bg={doc.playerBg ? "true" : undefined}
                  style={
                    {
                      display: "inline-block",
                      width:
                        b.kind === "video" && b.width ? b.width + "%" : "100%",
                      maxWidth: b.kind === "audio" ? 520 : 960,
                      textAlign: "left",
                      "--player-bg": doc.playerBg ?? doc.panel ?? "#15251d",
                      "--panel-color": doc.panel ?? "#15251d",
                      "--icon-color": doc.icons ?? "#ffffff",
                      "--progress-color": doc.progress ?? "#a4cc72",
                    } as CSSProperties
                  }
                >
                  <TelejkaPlayer
                    key={b.mediaId}
                    audio={b.kind === "audio"}
                    src={
                      "/api/sites/" +
                      (editing ? "" : "public/") +
                      b.kind +
                      "/" +
                      b.mediaId
                    }
                    name={b.text}
                    preload="metadata"
                    playsInline
                    aria-label={b.text}
                  />
                </div>
              )
            ) : b.kind === "button" ? (
              <a
                href={b.url || undefined}
                target="_blank"
                rel="noopener noreferrer nofollow"
                style={{
                  display: "inline-block",
                  background: doc.accent,
                  color: "#fff",
                  padding: "14px 26px",
                  borderRadius: 30,
                  fontWeight: 600,
                }}
              >
                {b.text}
              </a>
            ) : b.kind === "line" ? (
              <hr
                style={{
                  border: 0,
                  height: 1,
                  background: b.lineColor ?? doc.divider ?? "#bfc5bf",
                }}
              />
            ) : (
              <p style={{ fontSize: 18, lineHeight: 1.65, color: "inherit" }}>
                {b.text}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
