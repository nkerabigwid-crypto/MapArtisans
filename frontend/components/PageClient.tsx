import type { ReactNode } from "react";
import Logo from "./Logo";

/**
 * Page ouverte par un client depuis un de nos e-mails.
 *
 * Le logo dit de qui elle vient. Pas de menu ni d'« Essai gratuit » : il est déjà client.
 */
export default function PageClient({ children }: { children: ReactNode }) {
  return (
    <main className="stop">
      <Logo taille={1.3} />
      {children}
    </main>
  );
}
