import { ArtifactItem, ArtifactType } from "@/types/chat";

function parseAttrs(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /(\w+)="([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(attrString)) !== null) {
    attrs[match[1].toLowerCase()] = match[2];
  }
  return attrs;
}

function normalizeType(raw?: string): ArtifactType {
  const t = (raw ?? "").toLowerCase();
  if (t.includes("react") || t === "jsx" || t === "tsx") return "react";
  if (t.includes("svg")) return "svg";
  if (t.includes("mermaid")) return "mermaid";
  if (t.includes("html")) return "html";
  if (t.includes("markdown") || t === "md") return "markdown";
  return "code";
}

export function extractArtifactsFromMessage(
  content: string,
  messageId: string,
  existingArtifacts: ArtifactItem[] = []
): ArtifactItem[] {
  const artifactTagRegex = /<artifact\s+([^>]+)>([\s\S]*?)<\/artifact>/gi;
  const fencedBlockRegex = /```(html|svg|jsx|tsx|mermaid|markdown)\s*\n([\s\S]*?)```/gi;

  const found: ArtifactItem[] = [];
  const versionMap = new Map<string, number>();

  for (const a of existingArtifacts) {
    versionMap.set(a.identifier, Math.max(versionMap.get(a.identifier) ?? 0, a.version));
  }

  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = artifactTagRegex.exec(content)) !== null) {
    const attrs = parseAttrs(match[1]);
    const body = match[2].trim();
    if (!body) continue;

    const identifier = attrs.identifier || `artifact-${messageId}-${idx}`;
    const type = normalizeType(attrs.type || attrs.language);
    const nextVersion = (versionMap.get(identifier) ?? 0) + 1;
    versionMap.set(identifier, nextVersion);

    found.push({
      id: `${messageId}-art-${idx}`,
      identifier,
      title: attrs.title || `Artifact ${idx + 1}`,
      type,
      language: attrs.language || type,
      content: body,
      version: nextVersion,
      messageId,
      createdAt: new Date().toISOString(),
    });
    idx++;
  }

  if (found.length > 0) return found;

  while ((match = fencedBlockRegex.exec(content)) !== null) {
    const lang = match[1].toLowerCase();
    const body = match[2].trim();
    if (body.length < 40 && lang !== "mermaid") continue;

    const type = normalizeType(lang);
    const identifier = `${type}-preview-${idx}`;
    const nextVersion = (versionMap.get(identifier) ?? 0) + 1;
    versionMap.set(identifier, nextVersion);

    const titles: Record<ArtifactType, string> = {
      html: "Interactive HTML Preview",
      svg: "Vector SVG Graphic",
      react: "Interactive React Component",
      mermaid: "Mermaid Architecture Diagram",
      markdown: "Formatted Document",
      code: "Code Snippet",
    };

    found.push({
      id: `${messageId}-fence-${idx}`,
      identifier,
      title: titles[type],
      type,
      language: lang,
      content: body,
      version: nextVersion,
      messageId,
      createdAt: new Date().toISOString(),
    });
    idx++;
  }

  return found;
}
