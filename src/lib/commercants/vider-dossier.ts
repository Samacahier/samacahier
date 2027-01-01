// Même règle que `viderDossier` de la fonction « acces » (Deno ne partage pas ce code avec le site).
type Entree = { id: string | null; name: string };

export type Stockage = {
  list(dossier: string, options: { limit: number }): PromiseLike<{ data: Entree[] | null; error: unknown }>;
  remove(chemins: string[]): PromiseLike<{ error: unknown }>;
};

// Sous-dossiers (entrées sans id) compris. Borné : on échoue plutôt que de relister
// sans fin ce que le stockage ne retire pas.
export async function viderDossier(stockage: Stockage, dossier: string): Promise<boolean> {
  let precedent = "";
  for (let passe = 0; passe < 100; passe++) {
    const { data, error } = await stockage.list(dossier, { limit: 100 });
    if (error || !data) return false;
    if (data.length === 0) return true;
    const vu = data.map((e) => e.name).join("/");
    if (vu === precedent) return false;
    precedent = vu;
    for (const sous of data.filter((e) => e.id === null)) {
      if (!(await viderDossier(stockage, `${dossier}/${sous.name}`))) return false;
    }
    const fichiers = data.filter((e) => e.id !== null).map((e) => `${dossier}/${e.name}`);
    if (fichiers.length > 0 && (await stockage.remove(fichiers)).error) return false;
  }
  return false;
}
