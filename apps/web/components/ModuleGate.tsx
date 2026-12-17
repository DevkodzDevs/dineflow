"use client";
import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { gateFor, type GateCtx } from "@/lib/routeModule";

/**
 * The (app) layout's lock, asked again on every move inside the app. The layout runs on a full load only — a click to
 * another section keeps it as it was — so a link into a section this person does not have (an old bookmark in the menu,
 * a link a screen forgot to check) used to open it until the next reload. Now the screen is not drawn and the browser
 * goes where a reload would have sent it, with the same "isn't switched on" note (2026-12-17).
 */
export function ModuleGate({ gate, children }: { gate: GateCtx; children: ReactNode }) {
  const path = usePathname() ?? "";
  const router = useRouter();
  const to = gateFor(path, gate);
  useEffect(() => { if (to) router.replace(to); }, [to, router]);
  return to ? null : <>{children}</>;
}
