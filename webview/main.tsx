import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Excalidraw } from "@excalidraw/excalidraw";

type VsCodeApi = {
  postMessage: (msg: unknown) => void;
  getState: () => unknown;
  setState: (s: unknown) => void;
};

declare function acquireVsCodeApi(): VsCodeApi;

const vscodeApi: VsCodeApi = acquireVsCodeApi();

type FileData = {
  type?: string;
  version?: number;
  source?: string;
  elements?: unknown[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
};

const EMPTY_FILE: FileData = {
  type: "excalidraw",
  version: 2,
  source: "excalidraw-vscode",
  elements: [],
  appState: {},
  files: {},
};

function parseFile(text: string): FileData {
  if (!text.trim()) return EMPTY_FILE;
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    // fall through
  }
  return EMPTY_FILE;
}

function serialize(data: FileData): string {
  return JSON.stringify(data, null, 2);
}

function App() {
  const [initialText, setInitialText] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const latestRef = useRef<{ elements: unknown[]; appState: Record<string, unknown>; files: Record<string, unknown> }>({
    elements: [],
    appState: {},
    files: {},
  });
  const saveTimer = useRef<number | null>(null);
  const suppressOnChangeUntil = useRef<number>(0);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const msg = event.data as { type: string; text?: string; theme?: "light" | "dark" };
      if (msg?.type === "load" && typeof msg.text === "string") {
        suppressOnChangeUntil.current = Date.now() + 300;
        if (initialText === null) {
          setInitialText(msg.text);
        } else if (msg.text !== initialText) {
          setInitialText(msg.text);
          setReloadKey((k) => k + 1);
        }
      } else if (msg?.type === "theme" && (msg.theme === "light" || msg.theme === "dark")) {
        setTheme(msg.theme);
      }
    };
    window.addEventListener("message", handler);
    vscodeApi.postMessage({ type: "ready" });
    return () => window.removeEventListener("message", handler);
  }, [initialText]);

  const initialData = useMemo(() => {
    if (initialText === null) return null;
    const data = parseFile(initialText);
    return {
      elements: (data.elements as any[]) ?? [],
      appState: { ...(data.appState ?? {}), collaborators: new Map() },
      files: (data.files as any) ?? {},
      scrollToContent: true,
    };
  }, [initialText, reloadKey]);

  const handleChange = useCallback(
    (elements: readonly unknown[], appState: Record<string, unknown>, files: Record<string, unknown>) => {
      if (Date.now() < suppressOnChangeUntil.current) return;
      latestRef.current = {
        elements: [...elements],
        appState: serializableAppState(appState),
        files: files ?? {},
      };
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        const file: FileData = {
          type: "excalidraw",
          version: 2,
          source: "excalidraw-vscode",
          elements: latestRef.current.elements,
          appState: latestRef.current.appState,
          files: latestRef.current.files,
        };
        vscodeApi.postMessage({ type: "save", text: serialize(file) });
      }, 400);
    },
    []
  );

  if (initialData === null) {
    return <div style={{ padding: 16, fontFamily: "sans-serif" }}>Loading…</div>;
  }

  return (
    <div style={{ width: "100%", height: "100%" }}>
      <Excalidraw
        key={reloadKey}
        initialData={initialData as any}
        onChange={handleChange as any}
        theme={theme}
      />
    </div>
  );
}

// Strip runtime-only fields from appState before serializing to disk.
function serializableAppState(appState: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const skip = new Set([
    "collaborators",
    "isLoading",
    "errorMessage",
    "cursorButton",
    "contextMenu",
    "showHyperlinkPopup",
    "selectedLinearElement",
    "snapLines",
    "originSnapOffset",
    "pendingImageElementId",
  ]);
  for (const [k, v] of Object.entries(appState ?? {})) {
    if (skip.has(k)) continue;
    out[k] = v;
  }
  return out;
}

const rootEl = document.getElementById("root")!;
createRoot(rootEl).render(<App />);
