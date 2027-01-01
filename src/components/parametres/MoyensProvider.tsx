"use client";

import { createContext, useContext, type ReactNode } from "react";
import { MOYENS_PAR_DEFAUT, moyensProposes } from "@/lib/caisse/moyens";

const Contexte = createContext(MOYENS_PAR_DEFAUT);

export default function MoyensProvider({ actifs, children }: { actifs?: string[]; children: ReactNode }) {
  return <Contexte.Provider value={actifs ?? MOYENS_PAR_DEFAUT}>{children}</Contexte.Provider>;
}

export function useMoyens(courant?: string | null) {
  return moyensProposes(useContext(Contexte), courant);
}
