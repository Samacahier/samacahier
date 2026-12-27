import { createClient } from "@/lib/supabase/server";
import { cibleJournal } from "@/lib/admin/journal";

export type EntreeJournal = {
  action: string;
  cibleType?: string;
  cibleId?: string;
  resultat: "succes" | "refus" | "erreur";
  detail?: string;
  motif?: string;
};

// Écrit dans le journal d'audit via journaliser_admin (rôle, session et
// admin_id sont posés par la base). Ne fait jamais échouer l'action
// appelante ; l'erreur est tracée sans aucune donnée de client.
export async function journaliser(entree: EntreeJournal): Promise<void> {
  try {
    const supabase = await createClient();
    const cible = cibleJournal(entree.cibleId, entree.detail);
    const { error } = await supabase.rpc("journaliser_admin", {
      p_action: entree.action,
      p_cible_type: entree.cibleType ?? null,
      p_cible_id: cible.cibleId,
      p_resultat: entree.resultat,
      p_detail: cible.detail,
      p_motif: entree.motif ?? null,
    });
    if (error) console.error("[audit] journalisation échouée :", error.code);
  } catch {
    console.error("[audit] journalisation échouée");
  }
}
