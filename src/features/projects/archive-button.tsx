"use client";

import { useState, useTransition } from "react";
import { setArchivedAction } from "./actions";

export function ArchiveButton({ companyId, projectId, archived }: { companyId: string; projectId: string; archived: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div>
      <button
        type="button"
        className="btn-quiet"
        disabled={pending}
        onClick={() => {
          if (!archived && !window.confirm("Archive this project? It will be hidden from the main list and can be restored later.")) return;
          start(async () => { const r = await setArchivedAction(companyId, projectId, !archived); if (r?.error) setError(r.error); });
        }}
      >
        {pending ? "Saving…" : archived ? "Restore project" : "Archive project"}
      </button>
      {error && <p role="alert" className="field-error">{error}</p>}
    </div>
  );
}
