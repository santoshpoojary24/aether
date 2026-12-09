import { ChatMessage } from "@/types/chat";

export function formatConversationMarkdown(title: string, thread: ChatMessage[]): string {
  const header = `# ${title}\n\n_Exported from Aether AI on ${new Date().toLocaleString()}_\n\n---\n\n`;
  const body = thread
    .map((m) => {
      const speaker = m.role === "user" ? "### User" : `### Assistant${m.model ? ` (${m.model})` : ""}`;
      const thinking = m.thinkingContent
        ? `<details><summary>Thinking</summary>\n\n${m.thinkingContent}\n\n</details>\n\n`
        : "";
      return `${speaker}\n\n${thinking}${m.content}`;
    })
    .join("\n\n---\n\n");
  return header + body;
}

export function downloadTextFile(filename: string, content: string, mimeType = "text/plain") {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportConversationPdf(title: string, thread: ChatMessage[]) {
  const win = window.open("", "_blank", "width=900,height=720");
  if (!win) return;
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const rows = thread
    .map(
      (m) => `
      <section style="margin-bottom:20px;padding:14px 18px;border-radius:12px;background:${
        m.role === "user" ? "#F4F1EA" : "#FFFFFF"
      };border:1px solid #E5E0D5;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#475569;margin-bottom:8px;">
          ${m.role === "user" ? "User" : `Assistant (${esc(m.model || "Aether")})`}
        </div>
        <div style="white-space:pre-wrap;line-height:1.65;font-size:14px;">${esc(m.content)}</div>
      </section>`
    )
    .join("");

  win.document.write(`<!doctype html><html><head><title>${esc(title)}</title>
    <style>body{font-family:Georgia,serif;max-width:780px;margin:32px auto;padding:0 20px;color:#0F172A;background:#F4F7FB;}
    @media print{body{background:#fff;margin:0;}}</style></head>
    <body><h1 style="margin-bottom:4px;">${esc(title)}</h1>
    <p style="font-size:12px;color:#475569;margin-bottom:24px;">Exported from Aether AI · ${new Date().toLocaleString()}</p>
    ${rows}
    <script>window.onload=()=>window.print();</script></body></html>`);
  win.document.close();
}
