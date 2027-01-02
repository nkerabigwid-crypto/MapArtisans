import type { Metadata } from "next";
import Audit, { lireParametre, type ParametresAudit } from "@/components/marketing/Audit";
import { metadonneesAudit } from "@/lib/metadonneesAudit";

/** node:crypto et Redis : cette page fait un vrai relevé côté serveur. */
export const runtime = "nodejs";
/** Jamais mise en cache par Next : le cache utile est celui de Redis, qui
 *  porte aussi le quota. Un cache de page court-circuiterait le compteur. */
export const dynamic = "force-dynamic";

interface Props {
  searchParams: ParametresAudit;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  return metadonneesAudit(lireParametre(params, "nom"), lireParametre(params, "ville"), "en");
}

export default function Page({ searchParams }: Props) {
  return <Audit searchParams={searchParams} langue="en" />;
}
