// Types générés à la main à partir du schéma réel (information_schema +
// contraintes CHECK, vérifiées via `supabase db query --linked`).
// À régénérer avec `supabase gen types typescript` si le CLI est utilisable
// avec les droits nécessaires.

type Role = "commercant" | "admin";
export type ModePaiementVente = string; // un des moyens connus, ou un nom ajouté par le commerçant
type StatutVente = "paye" | "credit" | "impaye";
type SourceDepense = "caisse" | "poche";
type TypeMouvement = "entree" | "sortie";
type TypePoche = "caisse" | "poche";
type StatutCreance = "en_cours" | "soldee" | "en_retard";

type DocumentRow = {
  id: string;
  commercant_id: string;
  type: "devis" | "facture";
  numero: string;
  date_emission: string;
  client_id: string | null;
  client_nom: string;
  client_telephone: string | null;
  lignes: { produit_id?: string | null; pack_id?: string | null; description: string; quantite: number; prix_unitaire: number }[];
  remise: number;
  total: number;
  validite_jours: number | null;
  observations: string | null;
  vente_id: string | null;
  devis_id: string | null;
  annulee: boolean;
  created_at: string;
};

export type DocumentCommercial = DocumentRow;

export type Composant = { produit_id: string; nom: string; quantite: number };
export type Pack = { id: string; nom: string; prix: number; actif: boolean; composants: Composant[] };

type CommercantRow = {
  id: string;
  nom_commerce: string;
  adresse: string | null;
  telephone: string | null;
  created_at: string;
  logo_url: string | null;
  activite: string | null;
  ninea: string | null;
  rccm: string | null;
  telephone_pro: string | null;
  email_pro: string | null;
  ville_region: string | null;
  devise: string;
  solde_initial_caisse: number;
  solde_initial_poche: number;
  vente_hors_stock: boolean;
  delai_alerte_jours: number;
  moyens_paiement: string[];
  actif: boolean;
  admin_notifie: boolean;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          role: Role;
          nom: string;
          telephone: string | null;
          avatar_url: string | null;
          notif_nouveau_commercant: boolean;
          notif_commercant_inactif: boolean;
          notif_resume_hebdo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          role?: Role;
          nom?: string;
          telephone?: string | null;
          avatar_url?: string | null;
          notif_nouveau_commercant?: boolean;
          notif_commercant_inactif?: boolean;
          notif_resume_hebdo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      // Voir migration 20261226100000_equipe_admin_permissions (lecture seule).
      equipe_admin: {
        Row: {
          user_id: string;
          role: string;
          actif: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      commercants: {
        Row: CommercantRow;
        Insert: {
          id: string;
          nom_commerce: string;
          adresse?: string | null;
          telephone?: string | null;
          created_at?: string;
          logo_url?: string | null;
          activite?: string | null;
          ninea?: string | null;
          rccm?: string | null;
          telephone_pro?: string | null;
          email_pro?: string | null;
          ville_region?: string | null;
          devise?: string;
          solde_initial_caisse?: number;
          solde_initial_poche?: number;
          vente_hors_stock?: boolean;
          delai_alerte_jours?: number;
          moyens_paiement?: string[];
          actif?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["commercants"]["Insert"]>;
        Relationships: [];
      };
      mouvements_stock: {
        Row: {
          id: string;
          commercant_id: string;
          produit_id: string;
          type: "reception" | "casse" | "perte" | "comptage";
          quantite: number;
          prix_achat: number | null;
          groupe_id: string | null;
          fournisseur_id: string | null;
          observation: string | null;
          created_at: string;
        };
        // Écrit par mouvementer_stock et par le mobile, jamais par le site directement.
        Insert: never;
        Update: never;
        Relationships: [];
      };
      equipe_boutique: {
        Row: { user_id: string; commercant_id: string; nom: string; telephone: string; droits: string[]; actif: boolean; created_at: string };
        Insert: { user_id: string; commercant_id: string; nom: string; telephone: string; droits?: string[] };
        Update: { nom?: string; droits?: string[]; actif?: boolean };
        Relationships: [];
      };
      journal_boutique: {
        Row: { id: number; commercant_id: string; auteur_id: string | null; action: string; detail: string; created_at: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      packs: {
        Row: { id: string; commercant_id: string; nom: string; prix: number; actif: boolean; created_at: string };
        Insert: { nom: string; prix: number; actif?: boolean };
        Update: { nom?: string; prix?: number; actif?: boolean };
        Relationships: [];
      };
      pack_composants: {
        Row: { pack_id: string; commercant_id: string; produit_id: string; quantite: number };
        Insert: { pack_id: string; produit_id: string; quantite: number };
        Update: { quantite?: number };
        Relationships: [];
      };
      couts_ventes: {
        Row: {
          id: string;
          commercant_id: string;
          vente_id: string | null;
          vente_ligne_id: string | null;
          cout_unitaire: number;
        };
        // Rempli par la base à chaque vente ; l'application ne fait que lire.
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "couts_ventes_vente_id_fkey";
            columns: ["vente_id"];
            isOneToOne: true;
            referencedRelation: "ventes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "couts_ventes_vente_ligne_id_fkey";
            columns: ["vente_ligne_id"];
            isOneToOne: true;
            referencedRelation: "vente_lignes";
            referencedColumns: ["id"];
          },
        ];
      };
      vente_lignes: {
        Row: {
          pack_id: string | null;
          composants: Composant[] | null;
          id: string;
          vente_id: string;
          commercant_id: string;
          produit_id: string | null;
          description: string;
          quantite: number;
          prix_unitaire: number;
          montant: number;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["vente_lignes"]["Row"], "id" | "montant" | "created_at" | "pack_id" | "composants">;
        Update: Partial<Database["public"]["Tables"]["vente_lignes"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "vente_lignes_vente_fk";
            columns: ["vente_id", "commercant_id"];
            isOneToOne: false;
            referencedRelation: "ventes";
            referencedColumns: ["id", "commercant_id"];
          },
        ];
      };
      ventes: {
        Row: {
          id: string;
          commercant_id: string;
          description: string;
          quantite: number;
          prix_unitaire: number;
          montant_total: number;
          mode_paiement: ModePaiementVente;
          date_vente: string;
          created_at: string;
          produit_id: string | null;
          client_id: string | null;
          remise: number;
          statut: StatutVente;
          montant_encaisse: number | null;
          code_vente: string;
        };
        Insert: {
          id?: string;
          commercant_id: string;
          description: string;
          quantite?: number;
          prix_unitaire: number;
          montant_total: number;
          mode_paiement?: ModePaiementVente;
          date_vente?: string;
          created_at?: string;
          produit_id?: string | null;
          client_id?: string | null;
          remise?: number;
          statut?: StatutVente;
          montant_encaisse?: number | null;
          // Généré par le trigger ventes_set_code_vente si omis.
          code_vente?: string;
        };
        Update: Partial<Database["public"]["Tables"]["ventes"]["Insert"]>;
        Relationships: [];
      };
      depenses: {
        Row: {
          id: string;
          commercant_id: string;
          libelle: string;
          categorie: string | null;
          montant: number;
          date_depense: string;
          created_at: string;
          source: SourceDepense;
          mode_paiement: string | null;
          fournisseur_id: string | null;
        };
        Insert: {
          id?: string;
          commercant_id: string;
          libelle: string;
          categorie?: string | null;
          montant: number;
          date_depense?: string;
          created_at?: string;
          source?: SourceDepense;
          mode_paiement?: string | null;
          fournisseur_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["depenses"]["Insert"]>;
        Relationships: [];
      };
      stocks: {
        Row: {
          id: string;
          commercant_id: string;
          nom_article: string;
          quantite: number;
          unite: string;
          quantite_initiale: number | null;
          seuil_alerte: number;
          created_at: string;
          updated_at: string;
          categorie: string | null;
          prix_achat: number | null;
          prix_vente: number | null;
          fournisseur_id: string | null;
          code_produit: string;
          photo_url: string | null;
        };
        Insert: {
          id?: string;
          commercant_id: string;
          nom_article: string;
          quantite?: number;
          unite?: string;
          seuil_alerte?: number;
          created_at?: string;
          updated_at?: string;
          categorie?: string | null;
          prix_achat?: number | null;
          prix_vente?: number | null;
          fournisseur_id?: string | null;
          // Généré par le trigger stocks_set_code_produit si omis.
          code_produit?: string;
          photo_url?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["stocks"]["Insert"]>;
        Relationships: [];
      };
      creances: {
        Row: {
          id: string;
          commercant_id: string;
          client_nom: string;
          client_telephone: string | null;
          montant: number;
          montant_rembourse: number;
          statut: StatutCreance;
          date_echeance: string | null;
          created_at: string;
          client_id: string | null;
          vente_id: string | null;
        };
        Insert: {
          id?: string;
          commercant_id: string;
          client_nom: string;
          client_telephone?: string | null;
          montant: number;
          montant_rembourse?: number;
          statut?: StatutCreance;
          date_echeance?: string | null;
          created_at?: string;
          client_id?: string | null;
          vente_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["creances"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "creances_vente_meme_commercant_fkey";
            columns: ["vente_id"];
            isOneToOne: true;
            referencedRelation: "ventes";
            referencedColumns: ["id"];
          },
        ];
      };
      caisse: {
        Row: {
          id: string;
          commercant_id: string;
          type_mouvement: TypeMouvement;
          montant: number;
          motif: string | null;
          date_mouvement: string;
          created_at: string;
          type_poche: TypePoche;
          vente_id: string | null;
          depense_id: string | null;
          creance_id: string | null;
          mode_paiement: ModePaiementVente | null;
        };
        Insert: {
          id?: string;
          commercant_id: string;
          type_mouvement: TypeMouvement;
          montant: number;
          motif?: string | null;
          date_mouvement?: string;
          created_at?: string;
          type_poche?: TypePoche;
          vente_id?: string | null;
          depense_id?: string | null;
          mode_paiement?: ModePaiementVente | null;
        };
        Update: Partial<Database["public"]["Tables"]["caisse"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "caisse_vente_meme_commercant_fkey";
            columns: ["vente_id"];
            isOneToOne: false;
            referencedRelation: "ventes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "caisse_depense_meme_commercant_fkey";
            columns: ["depense_id"];
            isOneToOne: false;
            referencedRelation: "depenses";
            referencedColumns: ["id"];
          },
        ];
      };
      clotures: {
        Row: {
          id: string;
          commercant_id: string;
          jour: string;
          compte: number;
          attendu: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          commercant_id: string;
          jour: string;
          compte: number;
          attendu: number;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["clotures"]["Insert"]>;
        Relationships: [];
      };
      documents: {
        Row: DocumentRow;
        Insert: Partial<DocumentRow>;
        Update: Partial<DocumentRow>;
        Relationships: [];
      };
      clients: {
        Row: {
          id: string;
          commercant_id: string;
          nom: string;
          telephone: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          commercant_id: string;
          nom: string;
          telephone?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["clients"]["Insert"]>;
        Relationships: [];
      };
      fournisseurs: {
        Row: {
          id: string;
          commercant_id: string;
          nom: string;
          contact: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          commercant_id: string;
          nom: string;
          contact?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["fournisseurs"]["Insert"]>;
        Relationships: [];
      };
      admin_logs: {
        Row: {
          id: string;
          admin_id: string | null;
          action: string;
          commercant_id: string | null;
          detail: string | null;
          created_at: string;
          role_au_moment: string | null;
          cible_type: string | null;
          cible_id: string | null;
          resultat: "succes" | "refus" | "erreur" | null;
          session_ref: string | null;
          motif: string | null;
        };
        Insert: {
          id?: string;
          admin_id?: string | null;
          action: string;
          commercant_id?: string | null;
          detail?: string | null;
          created_at?: string;
          role_au_moment?: string | null;
          cible_type?: string | null;
          cible_id?: string | null;
          resultat?: "succes" | "refus" | "erreur" | null;
          session_ref?: string | null;
          motif?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["admin_logs"]["Insert"]>;
        Relationships: [];
      };
      // Ligne unique (id = 1) — voir migration 20261108130000_mode_maintenance.
      parametres_plateforme: {
        Row: {
          id: number;
          maintenance_active: boolean;
          maintenance_message: string | null;
          updated_at: string;
          updated_by: string | null;
          jours_inactivite: number;
        };
        Insert: {
          id?: number;
          jours_inactivite?: number;
          maintenance_active?: boolean;
          maintenance_message?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["parametres_plateforme"]["Insert"]>;
        Relationships: [];
      };
    };
    // Lecture des produits : prix d'achat vide sans le droit « stock » ou « rapports ».
    Views: {
      produits_boutique: {
        Row: Database["public"]["Tables"]["stocks"]["Row"];
        Relationships: [];
      };
      mouvements_boutique: {
        Row: Database["public"]["Tables"]["mouvements_stock"]["Row"];
        Relationships: [];
      };
    };
    // Voir migration 20261108120000_admin_kpis_et_ajuster_stock.
    Functions: {
      admin_kpis: {
        Args: Record<PropertyKey, never>;
        Returns: AdminKpisSql;
      };
      // Voir migration 20261230170000_seuil_inactivite.
      admin_definir_inactivite: {
        Args: { p_jours: number };
        Returns: number;
      };
      // Voir migration 20261230150000_packs.
      enregistrer_pack: {
        Args: { p_pack: object; p_composants: object[]; p_pack_id: string | null };
        Returns: Database["public"]["Tables"]["packs"]["Row"];
      };
      // Voir migration 20261230140000_documents.
      creer_devis: { Args: { p_doc: object; p_lignes: object[] }; Returns: DocumentRow };
      facturer_vente: { Args: { p_vente_id: string }; Returns: DocumentRow };
      convertir_devis: { Args: { p_devis_id: string; p_paiement: object }; Returns: DocumentRow };
      // Voir migration 20261230120000_encaisser_creance.
      encaisser_creance: {
        Args: { p_creance_id: string; p_montant: number; p_mode: string; p_date: string };
        Returns: undefined;
      };
      // Voir migration 20261230110000_mouvements_stock_web.
      mouvementer_stock: {
        Args: {
          p_produit_id: string;
          p_type: string;
          p_quantite: number;
          p_prix_achat: number | null;
          p_fournisseur_id: string | null;
          p_observation: string | null;
        };
        Returns: number;
      };
      // Voir migration 20261230100000_enregistrer_vente.
      enregistrer_vente: {
        Args: { p_vente: Record<string, unknown>; p_lignes: Record<string, unknown>[]; p_vente_id: string | null };
        Returns: Database["public"]["Tables"]["ventes"]["Row"];
      };
      supprimer_vente: {
        Args: { p_vente_id: string };
        Returns: undefined;
      };
      ajuster_stock_quantite: {
        Args: { p_produit_id: string; p_delta: number };
        Returns: undefined;
      };
      // Voir migration 20261108140000_admin_rapports_agreges.
      // Voir migration 20261209194940_fix_failles_moyennes (service_role).
      reserver_notification_inscription: {
        Args: { p_id: string };
        Returns: { nom_commerce: string; activite: string | null }[];
      };
      admin_ca_par_mois: {
        Args: { p_nombre_mois?: number };
        Returns: { mois: string; ca: number }[];
      };
      // Voir migration 20261203173636_admin_suivi_activite.
      enregistrer_depense: {
        Args: { p_depense: Record<string, unknown>; p_id?: string | null };
        Returns: undefined;
      };
      admin_activite_commercants: {
        Args: {
          p_filtre?: string;
          p_recherche?: string | null;
          p_limite?: number;
          p_decalage?: number;
        };
        Returns: ActiviteCommercantSql[];
      };
      admin_activite_compteurs: {
        Args: Record<PropertyKey, never>;
        Returns: { total: number; actifs: number; inactifs: number; jamais_vendu: number };
      };
      // Voir migration 20261208192141_admin_reinitialiser_code ; p_motif
      // (journalisé par la fonction) depuis 20261226140000.
      admin_reinitialiser_code: {
        Args: { p_user_id: string; p_liberer_numero?: boolean; p_motif?: string | null };
        Returns: { code: string | null; telephone: string }[];
      };
      // Voir migration 20261226100000_equipe_admin_permissions.
      role_equipe: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      a_permission: {
        Args: { p: string };
        Returns: boolean;
      };
      definir_role_equipe: {
        Args: { p_user: string; p_role: string; p_actif: boolean };
        Returns: undefined;
      };
      // Voir migration 20261226110000_audit_inalterable.
      journaliser_admin: {
        Args: {
          p_action: string;
          p_cible_type: string | null;
          p_cible_id: string | null;
          p_resultat: "succes" | "refus" | "erreur";
          p_detail?: string | null;
          p_motif?: string | null;
        };
        Returns: string;
      };
      // ca : null sans autorisation motivée en cours sur la boutique
      // (migration 20261226130000_admin_agregats_definer).
      admin_ca_par_commercant: {
        Args: { p_debut: string; p_fin: string; p_commercant_ids?: string[] };
        Returns: { commercant_id: string; ca: number | null; nombre_ventes: number }[];
      };
      // Fonctions de l'équipe sur les boutiques (migration 20261226140000) :
      // la table commercants n'est plus lisible que par son propriétaire.
      admin_boutiques: {
        Args: {
          p_recherche?: string | null;
          p_statut?: string;
          p_limite?: number;
          p_decalage?: number;
        };
        Returns: BoutiqueListeSql[];
      };
      admin_fiche_boutique: {
        Args: { p_id: string };
        Returns: FicheBoutiqueSql[];
      };
      admin_noms_boutiques: {
        Args: { p_ids: string[] | null };
        Returns: { id: string; nom_commerce: string }[];
      };
      // Voir migration 20261226150000_admin_kpis_v2 (boutiques.voir).
      admin_dernieres_inscriptions: {
        Args: { p_limite?: number };
        Returns: { id: string; nom_commerce: string; cree_le: string }[];
      };
      admin_definir_actif: {
        Args: { p_id: string; p_actif: boolean; p_motif: string };
        Returns: boolean;
      };
      // Voir migration 20261226160000_correctifs_revue_finale (equipe.gerer).
      admin_definir_maintenance: {
        Args: { p_actif: boolean; p_message?: string | null };
        Returns: boolean;
      };
      admin_soldes_initiaux: {
        Args: { p_id: string };
        Returns: { solde_initial_caisse: number; solde_initial_poche: number }[];
      };
      acces_expiration: {
        Args: { p_commercant: string };
        Returns: string | null;
      };
      ouvrir_acces_boutique: {
        Args: { p_commercant: string; p_motif: string };
        Returns: string;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

// Ligne renvoyée par public.admin_activite_commercants().
export type ActiviteCommercantSql = {
  id: string;
  nom_commerce: string;
  email: string | null;
  telephone: string | null;
  inscrit_le: string;
  derniere_connexion: string | null;
  derniere_vente: string | null;
  derniere_activite: string | null;
  nombre_ventes: number;
  statut: "actif" | "inactif";
  compte_actif: boolean;
  total: number;
  nom_commercant: string | null;
};

// Ligne renvoyée par public.admin_boutiques() : compteurs, aucun montant.
export type BoutiqueListeSql = {
  id: string;
  nom_commerce: string;
  telephone_pro: string | null;
  actif: boolean;
  cree_le: string;
  derniere_activite: string | null;
  nb_ventes: number;
  nb_produits: number;
  nb_total: number;
};

// Ligne renvoyée par public.admin_fiche_boutique() : aucun montant.
export type FicheBoutiqueSql = {
  id: string;
  nom_commerce: string;
  activite: string | null;
  adresse: string | null;
  ville_region: string | null;
  telephone: string | null;
  telephone_pro: string | null;
  email_pro: string | null;
  logo_url: string | null;
  ninea: string | null;
  rccm: string | null;
  devise: string | null;
  actif: boolean;
  cree_le: string;
  derniere_activite: string | null;
  derniere_vente: string | null;
  nb_ventes: number;
  nb_produits: number;
  nb_clients: number;
};

// Résultat JSON de la fonction SQL public.admin_kpis().
export type AdminKpisSql = {
  total_commercants: number;
  commercants_actifs: number;
  ca_cumule_mois: number;
  nouveaux_inscrits_7j: number;
  inactifs_14j: number;
  inscriptions_par_jour: { date: string; count: number }[] | null;
  // Ajouts 20261226150000 (comptes de l'équipe exclus de tous les compteurs).
  actives_14j: number;
  jamais_vendu: number;
  suspendus: number;
  nouveaux_30j: number;
  // Part entre 0 et 1 (4 décimales) ; null si aucune boutique active le mois précédent.
  retention: number | null;
};

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Commercant = Database["public"]["Tables"]["commercants"]["Row"];
export type Vente = Database["public"]["Tables"]["ventes"]["Row"];
export type VenteLigne = Database["public"]["Tables"]["vente_lignes"]["Row"];
export type VenteAvecLignes = Vente & {
  vente_lignes: VenteLigne[];
  creances?: Pick<Creance, "montant" | "montant_rembourse" | "statut"> | Pick<Creance, "montant" | "montant_rembourse" | "statut">[] | null;
};
export type Depense = Database["public"]["Tables"]["depenses"]["Row"];
export type Stock = Database["public"]["Tables"]["stocks"]["Row"];
export type Creance = Database["public"]["Tables"]["creances"]["Row"];
export type Caisse = Database["public"]["Tables"]["caisse"]["Row"];
export type Client = Database["public"]["Tables"]["clients"]["Row"];
export type Fournisseur = Database["public"]["Tables"]["fournisseurs"]["Row"];
export type AdminLog = Database["public"]["Tables"]["admin_logs"]["Row"];
