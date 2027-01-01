"use client";

import { createContext, useContext, type ReactNode } from "react";
import { peut, type Boutique, type Droit } from "@/lib/equipe/droits";

const PROPRIETAIRE: Boutique = { id: "", proprietaire: true, droits: [], actif: true };
const Contexte = createContext<Boutique>(PROPRIETAIRE);

export default function DroitsProvider({ boutique, children }: { boutique: Boutique | null; children: ReactNode }) {
  return <Contexte.Provider value={boutique ?? PROPRIETAIRE}>{children}</Contexte.Provider>;
}

export const useBoutique = () => useContext(Contexte);

export function usePeut() {
  const boutique = useBoutique();
  return (droit: Droit) => peut(boutique, droit);
}
