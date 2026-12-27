# Mise en service de l'admin plateforme

Runbook pour le porteur. **Rien de ce document n'a été exécuté** : toutes les commandes et
tous les blocs SQL sont des exemples à relire et à adapter. L'agent n'applique jamais ces
migrations ; c'est le porteur qui les exécute, sur le projet réel, après relecture.

Branche : `evolution/admin-plateforme` (issue de `fusion/v1-stab`). 7 migrations nouvelles,
dans `supabase/migrations/`.

## 1. Pré-requis et ordre

- [ ] Relire ce document avec le porteur avant toute application (étape 2 de la tâche 10).
- [ ] Comparer l'historique de production et le dossier de migrations :
      `supabase migration list` (côté porteur, projet lié). Toute migration appliquée en
      production mais absente de la branche doit être repérée. Cas connu : `mouvements_stock`
      est appliquée en production mais n'existe pas dans la base `fusion/v1-stab`.
      La migration `…120000_acces_donnees_boutique` protège cette table **seulement si elle
      existe au moment de l'application** (garde `to_regclass`). Si elle existe en production,
      vérifier après coup que ses policies de lecture n'ouvrent pas ses lignes à l'équipe
      sans accès motivé, et au besoin ajouter une migration séparée.
- [ ] S'assurer qu'aucune des 7 migrations n'est déjà présente dans l'historique de production.
- [ ] **Sauvegarde** : créer un point de restauration Supabase (Database > Backups) et faire
      un dump complet. Noter l'heure exacte.
- [ ] **Fenêtre** : heure creuse (commerçants peu actifs, le soir). Prévoir 1 à 2 heures.
- [ ] **Mode maintenance** activé avant la première migration, à partir de l'admin actuel
      (ou directement dans `parametres_plateforme`), et retiré seulement après les
      vérifications de la section 4.
- [ ] Qui exécute : **le porteur**, dans l'éditeur SQL Supabase ou avec la CLI, jamais l'agent.

Ordre d'application (ne pas en sauter, ne pas les permuter) :

1. `20261226100000_equipe_admin_permissions`
2. `20261226110000_audit_inalterable`
3. `20261226120000_acces_donnees_boutique`
4. `20261226130000_admin_agregats_definer`
5. `20261226140000_admin_boutiques_liste`
6. `20261226141000_admin_definir_actif_exclut_equipe`
7. `20261226150000_admin_kpis_v2`

Le déploiement du site (code) se fait **après** les migrations et la désignation des membres,
tant que le mode maintenance est actif.

## 2. Ce que change chaque migration

| # | Migration | Effet | Risque |
|---|---|---|---|
| 1 | équipe + permissions | Crée `equipe_admin` (rôles `super_admin`, `support`, `analyste`), `role_equipe()`, `a_permission()`, `definir_role_equipe()`. `is_admin()` devient « membre **actif** de l'équipe ». | **Seed** : tout compte `profiles.role = 'admin'` est inséré comme `super_admin` (une seule fois, `on conflict do nothing`). Ensuite, `profiles.role = 'admin'` seul ne donne plus aucun accès. |
| 2 | journal inaltérable | Ajoute 6 colonnes à `admin_logs` (rôle, cible, résultat, session, motif). Plus d'insert/update/delete pour les clients ; écriture par `journaliser_admin()` ; triggers qui refusent update, delete et truncate. | Irréversible en pratique : les lignes écrites restent. Anciennes lignes : nouvelles colonnes à `null`. |
| 3 | accès motivé | Crée `acces_donnees_boutique`, `acces_valide()`, `ouvrir_acces_boutique()` (30 min, une boutique à la fois, motif journalisé). **Recrée les policies** de ventes, clients, crédits, stocks, etc. : lecture = propriétaire ou accès en cours ; écriture = propriétaire seul. Supprime `commercants_delete`. | **Changement visible** : l'équipe ne lit plus ces données sans accès motivé. Une policy mal recréée peut bloquer un commerçant : tester l'app mobile (section 4). |
| 4 | agrégats `definer` | `admin_kpis` et agrégats passent en `security definer` avec permission précise. Code de l'app (réinitialisation, libération du numéro) : `comptes.reinitialiser`. Mise à jour de `parametres_plateforme` (maintenance) : `equipe.gerer`. **Supprime** la vue `admin_commercants_overview`. | Tout code externe qui lisait la vue casse (aucun dans `src/`). Le Support ne peut plus activer la maintenance. |
| 5 | liste des boutiques | `commercants_select` réservé au **propriétaire** ; `commercants_update` propriétaire seul. Nouvelles fonctions `admin_boutiques`, `admin_fiche_boutique`, `admin_noms_boutiques`, `admin_definir_actif`, `admin_soldes_initiaux`, `acces_expiration`. Supprime `admin_commercants_liste`. Recrée `admin_reinitialiser_code` (nouveau paramètre motif). | **Changement visible** : l'équipe ne lit plus `commercants` directement. Tout le code admin doit passer par ces fonctions : déployer le site de cette branche, pas l'ancien. |
| 6 | exclut l'équipe | `admin_definir_actif` refuse sa propre fiche et celle de tout membre de l'équipe ; ces fiches disparaissent des listes de boutiques. | Faible. |
| 7 | KPIs v2 | `admin_kpis` ajoute `actives_14j`, `jamais_vendu`, `suspendus`, `nouveaux_30j`, `retention` (sans retirer de clé) ; nouvelle `admin_dernieres_inscriptions`. Exclut les comptes équipe des compteurs. | Faible. Les chiffres de la Vue d'ensemble baissent légèrement (équipe exclue). |

Comportements à annoncer à l'équipe avant l'ouverture :

- L'équipe **ne lit plus** ventes, clients, crédits, stocks sans accès motivé de 30 minutes.
- `commercants_select` est réservé au propriétaire ; les écrans admin passent par des fonctions.
- La vue `admin_commercants_overview` n'existe plus.
- `profiles.role = 'admin'` ne suffit plus : il faut une ligne active dans `equipe_admin`.
- L'Analyste ne voit que la Vue d'ensemble (chiffres globaux, aucun nom de boutique).

## 3. Désigner les 4 membres

Cible : 2 `super_admin`, 1 `support`, 1 `analyste`.

Précondition : chaque compte doit **déjà exister dans `profiles`** (inscription faite, dans
l'app ou sur le site). `equipe_admin.user_id` référence `profiles(id)`. Les admins existants
(`profiles.role = 'admin'`) sont déjà `super_admin` grâce au seed de la migration 1 : vérifier
d'abord qui est présent.

Retrouver un UUID (éditeur SQL, exemple — à adapter) :

```sql
-- exemple — à adapter : remplacer <ADRESSE_A_RENSEIGNER> par l'adresse du membre
select id, email from auth.users where email = '<ADRESSE_A_RENSEIGNER>';
-- puis vérifier qu'il existe dans profiles :
select id, role from public.profiles where id = '<UUID_A_RENSEIGNER>';
-- état actuel de l'équipe :
select user_id, role, actif from public.equipe_admin;
```

**Méthode exacte.** L'écriture directe dans `equipe_admin` est interdite aux clients (le
rôle `authenticated` n'a que `select`) ; seule `definir_role_equipe()` écrit, et elle exige
d'être super admin via l'application. L'éditeur SQL Supabase s'exécute en tant que
propriétaire de la base, qui n'est pas soumis à ces `revoke` ni à la RLS : l'`insert` direct
y fonctionne. C'est la méthode d'amorçage ; elle ne laisse pas de ligne de journal.

```sql
-- exemple — à adapter : remplacer chaque <UUID_...> par l'identifiant à renseigner
insert into public.equipe_admin (user_id, role) values
  ('<UUID_SUPER_ADMIN_1>', 'super_admin'),
  ('<UUID_SUPER_ADMIN_2>', 'super_admin'),
  ('<UUID_SUPPORT>',       'support'),
  ('<UUID_ANALYSTE>',      'analyste')
on conflict (user_id) do update set role = excluded.role, actif = true, updated_at = now();
```

À savoir :

- Ne pas utiliser `select public.definir_role_equipe(...)` dans l'éditeur SQL : elle teste
  `auth.uid()`, qui est vide là-bas, donc elle refuse.
- Pour tous les changements **ultérieurs** (nouveau membre, changement de rôle,
  désactivation) : page **Équipe et rôles** de l'admin, par un super admin. Le dernier super
  admin actif ne peut pas être retiré.
- Un membre ajouté reste un compte `profiles` normal ; il a aussi une fiche boutique vide,
  exclue des listes et des chiffres depuis les migrations 6 et 7.

## 4. Vérifications après coup — **obligatoire avant ouverture à l'équipe**

Cette liste **remplace les captures d'écran par rôle** qui n'ont pas pu être faites en
développement (pas de Supabase local, pas de comptes de test). **Joindre une capture par rôle**
(Super Admin, Support, Analyste) au dossier de mise en service. Utiliser un compte de test
pour les suspensions.

Base et migrations

- [ ] `supabase migration list` : les 7 migrations sont appliquées, aucune erreur.
- [ ] `select user_id, role, actif from public.equipe_admin;` : 4 membres, rôles attendus.

Menu attendu par rôle (capture jointe pour chacun)

- [ ] **Super Admin** : Vue d'ensemble, Suivi d'activité, Rapports plateforme, Boutiques,
      Utilisateurs, Équipe et rôles, Journal d'audit, Mon compte.
- [ ] **Support** : comme ci-dessus **sans** Équipe et rôles ; Journal limité à ses propres actions.
- [ ] **Analyste** : Vue d'ensemble, Suivi d'activité, Rapports plateforme, Mon compte. Rien d'autre.
- [ ] Connexion par `/admin` réussie pour un Support et pour un Analyste (pas seulement un super admin).

Support

- [ ] La liste des boutiques s'affiche.
- [ ] Lecture directe de `commercants` (client authentifié, hors fonctions) : **0 ligne**.
- [ ] Ventes d'une boutique : **0 ligne** tant qu'aucun accès n'est ouvert.
- [ ] Ouverture d'un accès **avec motif** : les ventes de **cette seule boutique** sont lisibles
      pendant 30 minutes ; les autres boutiques restent à 0 ligne.
- [ ] Après expiration (ou ouverture sur une autre boutique), la lecture retombe à 0 ligne.
- [ ] Suspension d'un **compte test** avec motif : une ligne de journal (motif, rôle, résultat `succes`).
- [ ] Suspension de sa propre fiche ou d'un membre de l'équipe : refusée.

Analyste

- [ ] Seule la Vue d'ensemble : aucun nom de boutique, aucun montant par boutique.
- [ ] Appel direct de `admin_reinitialiser_code` : refusé (42501).
- [ ] Mise à jour de `parametres_plateforme` : refusée.

Super Admin

- [ ] Page Équipe visible ; changement de rôle d'un membre de test OK.
- [ ] Retirer ou désactiver le **dernier** super admin actif : refusé.
- [ ] Mode maintenance activable par le Super Admin seulement (le Support est refusé).

Journal

- [ ] Journal non modifiable : `update` et `delete` sur `admin_logs` refusés, y compris depuis
      un compte super admin via l'API.
- [ ] Les lignes de test créées ci-dessus apparaissent bien (une ligne par action).

Application mobile V2 (régression)

- [ ] Un commerçant peut se connecter, enregistrer une vente, ajouter un crédit, et la
      synchronisation hors ligne vers en ligne fonctionne (ventes, clients, crédits, stock).
- [ ] Le commerçant voit toujours **sa** fiche (`commercants_select` propriétaire) et ne peut
      pas modifier son champ `actif`.

Quand tout est coché et les 3 captures jointes : retirer le mode maintenance, ouvrir l'accès à l'équipe.

## 5. Marche arrière

Principe : **restaurer le point de restauration pris avant**, plutôt que d'écrire des
migrations « down ». Aucun SQL destructif automatique n'est fourni. La restauration efface
aussi les écritures faites depuis (ventes des commerçants comprises) : à décider avec le
porteur selon l'heure à laquelle le problème apparaît.

| Élément | Réversible ? |
|---|---|
| Policies recréées (migrations 3, 4, 5), fonctions, vue supprimée | Oui, par restauration ; à la main seulement avec un SQL écrit et validé pour l'occasion. |
| `equipe_admin`, `acces_donnees_boutique` (tables nouvelles) | Oui par restauration. |
| Colonnes ajoutées à `admin_logs` | Non sans restauration. |
| **Lignes du journal d'audit** | **Non** : inaltérables par conception. Les lignes écrites restent. |

En cas de problème grave après ouverture : remettre le site en **maintenance** (réservé au
Super Admin), corriger ou restaurer, puis refaire la section 4.

## 6. Points connus à traiter après la mise en service

Issus du journal des revues ; aucun ne bloque l'ouverture.

1. **Refus non journalisés** pour « maintenance » et « ajout » d'un membre : l'identifiant
   de cible est un texte, la fonction attend un UUID, l'erreur est avalée. Correctif prévu
   (n'envoyer l'UUID que s'il est valide, ajouter un test).
2. **Courriel d'inscription** : envoyé seulement aux comptes `profiles.role = 'admin'`
   (décision produit : un Support ou un Analyste ne le reçoit pas).
3. **Journal** : libellés manquants pour `definir_role_equipe` et `refus_permission`
   (affichage brut) ; la page n'est pas gardée côté serveur (la RLS ne renvoie rien).
4. **Équipe** : un super admin peut se rétrograder lui-même ; seul le « dernier super admin »
   est protégé. La recherche par courriel s'arrête à 50 000 comptes.
5. **Réinitialisation du code / libération du numéro** : deux lignes de journal par action
   (une côté SQL, une côté site avec le motif) : normal, ne pas y voir un doublon d'erreur.
6. **Motif** : pas de longueur maximale ; règle d'`ouvrir_acces_boutique` (5 caractères après
   `btrim`) un peu plus lâche que `motif_valide()` (espaces ignorés).
7. **Pagination** : `page` accepte des valeurs non entières, ce qui donne une erreur
   côté base ; recherche par téléphone à clarifier pour les formats `00221…`.
8. **Performance** : `admin_boutiques` fait plusieurs sous-requêtes par boutique et
   `acces_valide()` est évaluée par ligne ; sans souci à ≈ 1 200 boutiques, à surveiller si
   la base grossit.
