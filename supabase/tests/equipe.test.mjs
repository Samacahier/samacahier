// Comptes employés : chacun agit dans sa boutique selon ses droits, et nulle part ailleurs.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const id = (n) => `10000000-0000-0000-0000-00000000000${n}`;
const [A, B, V, G] = [1, 2, 3, 4].map(id);
const P = "70000000-0000-0000-0000-000000000001";
const PB = "70000000-0000-0000-0000-000000000002";

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test'), ('${B}', 'b@test'),
  ('${V}', '770000001@employe.sama-cahier.com'), ('${G}', '770000002@employe.sama-cahier.com');`);
const compte = async (sql) => (await db.query(sql)).rows[0];
verifier("un employé n'a pas de boutique à lui", (await compte(`select count(*)::int n from commercants where id in ('${V}','${G}')`)).n, 0);
await db.exec(`
  insert into public.stocks (id, commercant_id, nom_article, quantite) values ('${P}', '${A}', 'Riz', 10), ('${PB}', '${B}', 'Mil', 10);
  insert into public.equipe_boutique (user_id, commercant_id, nom, telephone, droits) values
    ('${V}', '${A}', 'Vendeur', '770000001', '{}'),
    ('${G}', '${A}', 'Gérant', '770000002', '{corriger,stock,argent,rapports}');
`);

const appel = (uid, sql, params = []) => comme(db, uid, sql, params).then((r) => r[0] ?? "vide", (e) => e.message);
const nb = async (uid, table) => (await appel(uid, `select count(*)::int n from public.${table}`)).n;
const vendre = (uid, produit = P, vente = null, statut = "paye", client = null) =>
  appel(uid, `select id from public.enregistrer_vente($1, $2, $3)`, [
    JSON.stringify({ statut, client_id: client }),
    JSON.stringify([{ produit_id: produit, description: "Riz", quantite: 1, prix_unitaire: 1000 }]),
    vente,
  ]);
const stock = async (p = P) => Number((await compte(`select quantite from stocks where id='${p}'`)).quantite);
const refuse = (r) => typeof r === "string" && /row-level security|droit|introuvable|permission denied/i.test(r);

const v1 = await vendre(V);
verifier("vendeur : vente, stock et caisse de la boutique",
  [(await compte(`select commercant_id from ventes where id='${v1.id}'`)).commercant_id, await stock(), (await compte(`select count(*)::int n from caisse`)).n], [A, 9, 1]);
verifier("vendeur : pas le produit d'une autre boutique", [await vendre(V, PB), await stock(PB)], ["Produit introuvable.", 10]);
verifier("propriétaire : pas non plus", await vendre(A, PB), "Produit introuvable.");
verifier("vendeur : ne modifie pas", await vendre(V, P, v1.id), "Vous n'avez pas le droit de modifier une vente.");
verifier("vendeur : ne supprime pas", refuse(await appel(V, `select public.supprimer_vente($1)`, [v1.id])), true);
await appel(V, `update public.ventes set montant_total = 1`);
await appel(V, `update public.stocks set quantite = 999`);
verifier("vendeur : aucune écriture directe", [(await compte(`select montant_total::int m from ventes`)).m, await stock()], [1000, 9]);
verifier("vendeur : ni caisse ni dépenses", [await nb(V, "caisse"), await nb(V, "depenses")], [0, 0]);
verifier("vendeur : voit les produits de sa boutique seulement", await nb(V, "produits_boutique"), 1);
verifier("vendeur : pas de réapprovisionnement", refuse(await appel(V, `select public.mouvementer_stock($1, 'reception', 5)`, [P])), true);
verifier("vendeur : pas de dépense", refuse(await appel(V, `insert into public.depenses (commercant_id, libelle, montant) values ('${A}', 'x', 1)`)), true);
verifier("vendeur : ne se donne pas de droits", refuse(await appel(V, `update public.equipe_boutique set droits = '{stock}' returning 1`)) || (await compte(`select cardinality(droits) n from equipe_boutique where user_id='${V}'`)).n === 0, true);
verifier("personne ne s'ajoute à une équipe", refuse(await appel(B, `insert into public.equipe_boutique (user_id, commercant_id, nom, telephone) values ('${B}', '${A}', 'x', 'x')`)), true);

const c = await appel(V, `insert into public.clients (commercant_id, nom) values ('${A}', 'Awa') returning id`);
verifier("vendeur : crée un client", typeof c.id, "string");
const vc = await vendre(V, P, null, "credit", c.id);
const creance = await compte(`select id from creances where vente_id='${vc.id}'`);
await appel(V, `select public.encaisser_creance($1, 400, 'especes')`, [creance.id]);
verifier("vendeur : encaisse un crédit et le voit", [(await compte(`select montant_rembourse::int m from creances`)).m, await nb(V, "caisse")], [400, 1]);

const d = await appel(V, `select id from public.creer_devis($1, $2)`, [JSON.stringify({ client_nom: "Modou" }), JSON.stringify([{ description: "x", quantite: 1, prix_unitaire: 500 }])]);
const f = await appel(V, `select id, numero from public.convertir_devis($1, $2)`, [d.id, JSON.stringify({ statut: "paye" })]);
verifier("vendeur : devis puis facture", f.numero?.startsWith("F-"), true);
verifier("vendeur : n'annule pas une facture", await appel(V, `update public.documents set annulee = true where id = $1`, [f.id]), "Vous n'avez pas le droit d'annuler une facture.");
const autre = await appel(B, `select id from public.creer_devis($1, $2)`, [JSON.stringify({ client_nom: "Secret" }), JSON.stringify([{ description: "x", quantite: 1, prix_unitaire: 1 }])]);
const vb = await vendre(V);
const fb = await appel(V, `select client_nom from public.facturer_vente($1, $2)`, [vb.id, autre.id]);
verifier("une facture ne lit pas le devis d'une autre boutique", fb.client_nom === "Secret", false);

verifier("gérant : réapprovisionne", Number((await appel(G, `select public.mouvementer_stock($1, 'reception', 5) as q`, [P])).q) > 0, true);
await appel(G, `insert into public.depenses (commercant_id, libelle, montant) values ('${A}', 'Loyer', 500)`);
verifier("gérant : dépense et caisse visibles", [await nb(G, "depenses"), (await nb(G, "caisse")) > 0], [1, true]);
verifier("gérant : supprime une vente", await appel(G, `select public.supprimer_vente($1)`, [v1.id]), { supprimer_vente: "" });
verifier("gérant : ne touche pas à l'autre boutique", [await nb(G, "stocks"), refuse(await appel(B, `select public.supprimer_vente($1)`, [vc.id]))], [1, true]);

const notes = (await comme(db, A, `select action, auteur_id from public.journal_boutique`));
const de = (action) => notes.find((n) => n.action === action)?.auteur_id;
verifier("journal : auteurs", [de("Vente"), de("Vente supprimée"), de("Réapprovisionnement"), de("Dépense")], [V, G, G, G]);
verifier("journal réservé au propriétaire", [await nb(G, "journal_boutique"), await nb(B, "journal_boutique")], [0, 1 - 1]);

await appel(A, `update public.equipe_boutique set actif = false where user_id = '${V}'`);
verifier("accès coupé : rien à lire ni à vendre", [await nb(V, "stocks"), await nb(V, "ventes"), await vendre(V)], [0, 0, "Vous n'avez pas le droit de vendre."]);

await db.exec(`delete from auth.users where id = '${A}'`);
verifier("boutique supprimée avec son équipe", (await compte(`select count(*)::int n from equipe_boutique`)).n, 0);

terminer();
