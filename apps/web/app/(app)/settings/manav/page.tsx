import { headers } from "next/headers";
import Link from "next/link";
import { serverApi, type Me } from "@/lib/server-api";
import { Card, PageHeader } from "@/components/ui";
import { ManavControls } from "@/components/settings/ManavControls";

export default async function ManavSettings() {
  const me = await serverApi<Me>("/auth/me");
  const host = (await headers()).get("host");
  const standalone = Boolean(process.env.MANAV_CONTROL_URL && host === "127.0.0.1:" + process.env.PORT);
  const admin = me.role === "owner" || me.role === "admin";
  return (
    <>
      <PageHeader title="Manav Settings" />
      <div className="space-y-4">
        <Card className="p-4">
          <h2 className="font-semibold">General</h2>
          <Link className="underline" href="/settings/general">Business profile, language and appearance</Link>
          <p>Use the business date control in the header to set your working date.</p>
        </Card>
        <Card className="p-4">
          <h2 className="font-semibold">Printing and hardware</h2>
          <Link className="underline" href="/settings/print">Receipt width, printer and print preview</Link>
        </Card>
        <ManavControls admin={admin} standalone={standalone} />
        <Card className="p-4">
          <h2 className="font-semibold">Network</h2>
          <p>{standalone ? "Standalone · local data" : "Connected to the Manav server"}</p>
          <p>Use the Terminal launcher to select and test a server address.</p>
        </Card>
        <Card className="p-4"><h2 className="font-semibold">Updates</h2><p>Install approved Windows releases to update Manav.</p></Card>
        <Card className="p-4"><h2 className="font-semibold">About</h2><p>Manav 0.1.0</p></Card>
      </div>
    </>
  );
}
