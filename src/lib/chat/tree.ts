import { ChatMessage } from "@/types/chat";

export interface BranchInfo {
  siblings: ChatMessage[];
  activeIndex: number; // 0-based
}

/**
 * Given a flat list of tree-structured messages (linked via parentId) and a map of
 * selected child IDs per parent key ("root" for null parentId), returns the active
 * linear conversation thread and sibling branch metadata per message.
 */
export function resolveActiveThread(
  allMessages: ChatMessage[],
  selectedBranchByParent: Record<string, string>
): { thread: ChatMessage[]; branches: Record<string, BranchInfo> } {
  const childrenMap = new Map<string, ChatMessage[]>();

  for (const msg of allMessages) {
    const key = msg.parentId ?? "root";
    const list = childrenMap.get(key) ?? [];
    list.push(msg);
    childrenMap.set(key, list);
  }

  // Sort siblings chronologically
  for (const list of childrenMap.values()) {
    list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  const thread: ChatMessage[] = [];
  const branches: Record<string, BranchInfo> = {};

  let currentParentKey = "root";
  const visited = new Set<string>();

  while (true) {
    const siblings = childrenMap.get(currentParentKey);
    if (!siblings || siblings.length === 0) break;

    const preferredId = selectedBranchByParent[currentParentKey];
    let activeIdx = siblings.findIndex((s) => s.id === preferredId);
    if (activeIdx === -1) activeIdx = siblings.length - 1; // Default to latest branch

    const activeMsg = siblings[activeIdx];
    if (visited.has(activeMsg.id)) break;
    visited.add(activeMsg.id);

    thread.push(activeMsg);
    branches[activeMsg.id] = { siblings, activeIndex: activeIdx };
    currentParentKey = activeMsg.id;
  }

  return { thread, branches };
}
