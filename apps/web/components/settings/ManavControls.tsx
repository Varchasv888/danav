"use client";

import { useEffect, useState } from "react";
import { Button, Card, Input } from "@/components/ui";

type Runtime = {
  stage: string;
  autoStart: boolean;
  data: string;
  pgPort: number;
  lanOrigin?: string;
  databaseVersion: string;
  backupSchedule: boolean;
  lastBackup: { at: string } | null;
  backups: string[];
};

export function ManavControls({ admin, standalone }: { admin: boolean; standalone: boolean }) {
  const [runtime, setRuntime] = useState<Runtime>();
  const [lite, setLite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [scan, setScan] = useState("");
  const [backup, setBackup] = useState("");

  async function refresh() {
    const response = await fetch("/api/desktop-control", { cache: "no-store" });
    if (!response.ok) throw new Error("Local service status is unavailable.");
    setRuntime(await response.json() as Runtime);
  }

  useEffect(() => {
    setLite(localStorage.getItem("manav.lite") === "1");
    if (standalone && admin) void refresh().catch((error: Error) => setMessage(error.message));
  }, [admin, standalone]);

  async function action(name: string, extra?: object) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/desktop-control?action=" + name, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(extra ?? {}),
      });
      if (response.ok && name === "diagnostics") {
        const url = URL.createObjectURL(await response.blob());
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "manav-diagnostics.zip";
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The operation could not be completed.");
      setMessage(result.restoredDatabase ? "Restored and checked in " + result.restoredDatabase :
        result.connected ? "Database connection successful." : "Operation completed.");
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "The operation failed."); }
    finally { setBusy(false); }
  }

  return (
    <>
      {admin && standalone ? <Card className="space-y-3 p-4">
        <h2 className="font-semibold">Database</h2>
        {runtime ? <>
          <p>Status {runtime.stage} · PostgreSQL {runtime.databaseVersion} · port {runtime.pgPort}</p>
          <p className="break-all">{runtime.data}</p>
          <p>LAN endpoint {runtime.lanOrigin ?? "Off"}</p>
          <p>Last verified backup {runtime.lastBackup ? new Date(runtime.lastBackup.at).toLocaleString() : "Pending"}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void action("test")}>Test connection</Button>
            <Button disabled={busy} onClick={() => void action("backup")}>Back up now</Button>
            <Button disabled={busy} onClick={() => {
              if (window.confirm("Restart the local database? Finish any active transactions first.")) void action("restart");
            }}>Restart database</Button>
            <Button disabled={busy} onClick={() => void action("schedule", { enabled: !runtime.backupSchedule })}>
              {runtime.backupSchedule ? "Disable nightly backup" : "Enable nightly backup"}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Backup archive" value={backup} onChange={(event) => setBackup(event.target.value)}>
              <option value="">Select verified archive</option>
              {runtime.backups.map((file) => <option key={file}>{file}</option>)}
            </select>
            <Button disabled={busy || !backup} onClick={() => {
              if (window.confirm("Restore to a separate verification database? The active database stays online.")) {
                void action("restore", { file: backup });
              }
            }}>Restore for verification</Button>
          </div>
        </> : null}
        <h3 className="font-semibold">Diagnostics</h3>
        <Button disabled={busy} onClick={() => void action("diagnostics")}>Export diagnostics</Button>
        <p role="status">{message}</p>
      </Card> : null}
      <Card className="space-y-2 p-4">
        <h2 className="font-semibold">Performance</h2>
        <label className="flex gap-2"><input type="checkbox" checked={lite} onChange={(event) => {
          const enabled = event.target.checked;
          setLite(enabled);
          document.documentElement.dataset.manavLite = enabled ? "1" : "0";
          localStorage.setItem("manav.lite", enabled ? "1" : "0");
        }} />Lite mode</label>
        {admin && standalone && runtime ? <label className="flex gap-2">
          <input type="checkbox" checked={runtime.autoStart} disabled={busy}
            onChange={(event) => void action("autostart", { enabled: event.target.checked })} />
          Start Manav at Windows sign-in
        </label> : null}
      </Card>
      <Card className="space-y-2 p-4">
        <h2 className="font-semibold">Scanner test</h2>
        <Input aria-label="Scanner input" value={scan} onChange={(event) => setScan(event.target.value)} />
        <p role="status">{scan ? "Received " + scan.length + " characters" : "Scan a barcode into the field."}</p>
      </Card>
    </>
  );
}
