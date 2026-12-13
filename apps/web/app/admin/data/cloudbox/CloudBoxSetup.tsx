"use client";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Note } from "../bits";
import type { SetupInfo } from "../servers/Setup";
import { CopyBlock } from "../nas/NasSetup";
import s from "../Data.module.css";

/** The box's name on InstaBox — the same one in every command below, so the steps can be pasted as they are. */
export const BOX_NAME = "dineflow-backup";

/** The block pasted inside the box: the node program, the installer, the .env that carries this server's token, then a check. */
export function insideBlock(setup: SetupInfo, token: string | null, base: string) {
  return `mkdir -p ~/dineflow-node && cd ~/dineflow-node
curl -fsSLO ${base}/data-node/dineflow-data-node.mjs
curl -fsSLO ${base}/data-node/install-linux.sh
cat > .env <<'EOF'
DINEFLOW_URL=${setup.url}
DINEFLOW_ANON_KEY=${setup.anonKey}
DINEFLOW_NODE_TOKEN=${token ?? "<the token shown when the Cloud Box was added — Rotate token on its dashboard makes a new one>"}
TZ=UTC
DINEFLOW_NIGHTLY_HOUR=20
EOF
sudo env "PATH=$PATH" bash install-linux.sh
date -u; systemctl is-active dineflow-data-node
`;
}

/** How to put the data node on an InstaBox machine: four commands on your computer, one block inside the box, then back here.
 *  The token shows only when it was just made. The site address is read after mount, so the server and the browser draw the same text. */
export function CloudBoxSetup({ name, token, setup }: { name: string; token: string | null; setup: SetupInfo }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const base = setup.base || origin || "https://<your DineFlow address>";
  return (
    <div className="grid gap-4" data-cloudbox-setup>
      {token ? <Note tone="warn" data-setup-token>This token is shown <b>once</b>. The block in step 5 already carries it — copy it now; if it is lost, use Rotate token on the dashboard for a new one.</Note>
        : <Note>The token was shown when {name} was added. If you no longer have it, open its dashboard and press <b>Rotate token</b>, then paste step 5 again with the new one.</Note>}
      <ol className={s.stepsList}>
        <li className={s.stepRow} data-cloudbox-step="signin"><div><b>On your computer: sign in to InstaBox</b>
          <CopyBlock text="npx instabox@latest" label="instabox sign in" />
          <span className="text-[var(--color-label-2)]">It opens a browser; sign in or make a free account. Needs Node.js on your computer.</span></div></li>
        <li className={s.stepRow} data-cloudbox-step="create"><div><b>Make the machine</b>
          <CopyBlock text={`instabox create --name ${BOX_NAME}`} label="instabox create" />
          <span className="text-[var(--color-label-2)]">The free plan allows one machine per account.</span></div></li>
        <li className={s.stepRow} data-cloudbox-step="key"><div><b>Make a key DineFlow can use</b>
          <CopyBlock text="instabox keys create --name dineflow --scope machines:write" label="instabox keys create" />
          <span className="text-[var(--color-label-2)]">Paste the key into the <b>InstaBox account</b> box on this page and press Save. DineFlow keeps it on its server and never shows it again.</span></div></li>
        <li className={s.stepRow} data-cloudbox-step="ssh"><div><b>Open a terminal inside the box</b>
          <CopyBlock text={`instabox ssh ${BOX_NAME}`} label="instabox ssh" /></div></li>
        <li className={s.stepRow} data-cloudbox-step="inside"><div><b>Inside the box, paste this whole block</b>
          <CopyBlock text={insideBlock(setup, token, base)} label="inside the box" />
          <span className="text-[var(--color-label-2)]">It downloads the backup program, writes its settings, installs it as a service that starts at boot, and prints the box&apos;s clock and <code>active</code> when it runs.</span></div></li>
        <li className={s.stepRow} data-cloudbox-step="back"><div><b>Come back here</b>
          <span className="text-[var(--color-label-2)]">Press <b>Find my machines</b>, pick <code>{BOX_NAME}</code>, Save, then <b>Check now</b>. Within a minute <b>{name}</b> shows online with its disk.</span></div></li>
      </ol>
      <Note>The program opens no port and never holds the database password: it asks DineFlow for work every minute and needs only outgoing internet to {setup.base || origin || "DineFlow"}. <a className="underline" href="/data-node/dineflow-data-node.mjs" download data-setup-download="node"><Download size={12} className="inline" aria-hidden /> The program itself</a>, if you would rather read it first.</Note>
    </div>
  );
}
