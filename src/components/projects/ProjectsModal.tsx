"use client";

import { useEffect, useState } from "react";
import { FolderPlus, Upload, X, CheckCircle2, FileText, Trash2 } from "lucide-react";
import { useChatStore } from "@/store/useChatStore";
import { ProjectDocument } from "@/types/chat";

export function ProjectsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { projects, addProject, setActiveProjectId, activeProjectId } = useChatStore();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [docsByProject, setDocsByProject] = useState<Record<string, ProjectDocument[]>>({});

  const refreshDocuments = async () => {
    try {
      const res = await fetch("/api/documents");
      if (!res.ok) return;
      const data = await res.json();
      const grouped: Record<string, ProjectDocument[]> = {};
      for (const d of (data.documents ?? []) as ProjectDocument[]) {
        if (!d.projectId) continue;
        const list = grouped[d.projectId] ?? [];
        list.push(d);
        grouped[d.projectId] = list;
      }
      setDocsByProject(grouped);
    } catch {
      // Offline / guest
    }
  };

  useEffect(() => {
    if (!open) return;
    refreshDocuments();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    let created = {
      id: crypto.randomUUID(),
      name: name.trim(),
      description: description.trim(),
      systemInstructions: instructions.trim(),
      color: "#4F46E5",
      updatedAt: new Date().toISOString(),
    };

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(created),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.project) created = data.project;
      }
    } catch {
      // Guest fallback
    }

    addProject(created);
    setActiveProjectId(created.id);
    setName("");
    setDescription("");
    setInstructions("");
  };

  const handleKnowledgeUpload = async (projectId: string, file: File) => {
    setUploadingFor(projectId);
    setUploadNotice(null);
    const form = new FormData();
    form.append("file", file);
    form.append("projectId", projectId);

    try {
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = await res.json();
      setUploadNotice(
        `Indexed "${file.name}" (${data.indexedChunks ?? 0} pgvector chunks)`
      );
      await refreshDocuments();
    } finally {
      setUploadingFor(null);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    const res = await fetch(`/api/documents?id=${encodeURIComponent(docId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setUploadNotice("Removed document and purged pgvector embeddings.");
      await refreshDocuments();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-3xl glass-elevated p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-display font-semibold tracking-tight text-2xl">Projects & Knowledge Bases</h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              Group chats with persistent system instructions and manageable pgvector RAG files.
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="space-y-3 mb-6 p-4 rounded-2xl border border-black/10 dark:border-white/10">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Project name (e.g., Backend Architecture)"
              className="px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
              required
            />
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description"
              className="px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
            />
          </div>
          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={3}
            placeholder="Custom system instructions applied to every chat in this project..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-midnight-900 border border-black/10 dark:border-white/10 text-sm outline-none focus:border-aurora"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-sm font-medium transition-colors"
          >
            <FolderPlus className="w-4 h-4" /> Create Project
          </button>
        </form>

        {uploadNotice && (
          <div className="mb-4 flex items-center gap-2 text-xs px-3.5 py-2 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4" /> {uploadNotice}
          </div>
        )}

        <div className="space-y-3">
          {projects.length === 0 ? (
            <p className="text-sm text-[#475569] dark:text-[#94A3B8] text-center py-6">
              No projects yet. Create one above to attach shared knowledge documents.
            </p>
          ) : (
            projects.map((p) => {
              const docs = docsByProject[p.id] ?? [];
              return (
                <div
                  key={p.id}
                  className={`p-4 rounded-2xl border transition-all space-y-3 ${
                    activeProjectId === p.id
                      ? "border-aurora bg-aurora/5"
                      : "border-black/10 dark:border-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveProjectId(activeProjectId === p.id ? null : p.id);
                          onClose();
                        }}
                        className="font-medium text-sm hover:text-aurora text-left"
                      >
                        {p.name}
                      </button>
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                        {p.description || p.systemInstructions || "No instructions set"}
                      </p>
                    </div>

                    <label className="shrink-0 cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-black/10 dark:border-white/10 hover:border-aurora text-xs font-medium">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingFor === p.id ? "Indexing..." : "Add RAG File"}
                      <input
                        type="file"
                        accept=".pdf,.docx,.xlsx,.csv,.md,.txt,.ts,.py,.json"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleKnowledgeUpload(p.id, file);
                        }}
                      />
                    </label>
                  </div>

                  {docs.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-black/5 dark:border-white/5">
                      {docs.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-3.5 h-3.5 text-aurora shrink-0" />
                            <span className="truncate font-medium">{doc.fileName}</span>
                            <span className="text-[10px] text-[#475569] shrink-0">
                              {(doc.sizeBytes / 1024).toFixed(1)} KB · {doc.chunkCount} chunks
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteDoc(doc.id)}
                            className="p-1 rounded hover:text-red-500 transition-colors"
                            title="Delete file & embeddings"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
