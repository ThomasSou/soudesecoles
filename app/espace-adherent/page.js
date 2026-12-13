"use client";

import { telechargerAvecJeton } from "../lib/telechargement";
import AvertissementHelloAsso from "../AvertissementHelloAsso";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import FormulaireContact from "../formulaire-contact";
import { createClient } from "../lib/supabaseClient";
import {
  currentSchoolYear,
  findCurrentMembership,
  isMembershipValid,
} from "../lib/anneeScolaire";
import { enseignantDuNiveau } from "../lib/classesReference";

const EMPTY_CHILD = { firstName: "", lastName: "", classLevel: "", teacherName: "" };

const PAYMENT_LABELS = {
  helloasso: "HelloAsso",
  sumup: "Carte bancaire",
  especes: "Espèces",
  cheque: "Chèque",
};

function formatPurchaseDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatCreneauBenevole(debut, fin) {
  if (!debut || !fin) return "";
  const d = new Date(debut);
  const f = new Date(fin);
  const jour = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const heureDebut = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const heureFin = f.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return `${jour} — ${heureDebut} à ${heureFin}`;
}

const TARIFS_ADHESION = [
  { id: "jaime", label: "J'aime", montant: 17 },
  { id: "passionnement", label: "Passionnément", montant: 20 },
  { id: "folie", label: "À la folie", montant: 25 },
];
const MONTANT_LIBRE_MIN = 17;

// Paiement de la cotisation depuis l'espace adhérent : choix d'une formule
// (ou montant libre), puis redirection vers la page de paiement HelloAsso.
// HelloAsso refuse d'être affiché dans une fenêtre intégrée (iframe), d'où
// la redirection en pleine page ; le retour se fait via returnUrl.
function AdhesionPaiement({ accessToken, onPaid }) {
  const [choix, setChoix] = useState("jaime");
  const [montantLibre, setMontantLibre] = useState("");
  const [etape, setEtape] = useState("choix"); // choix | paiement | verification
  const [redirectUrl, setRedirectUrl] = useState(null);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  const montant =
    choix === "libre" ? Number(montantLibre) || 0 : TARIFS_ADHESION.find((t) => t.id === choix)?.montant || 0;

  // Retour depuis HelloAsso après un paiement en pleine page : on nettoie
  // l'URL puis on vérifie auprès de HelloAsso que le paiement est bien passé.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const retour = params.get("adhesion");
    if (retour === "retour") {
      window.history.replaceState(null, "", window.location.pathname);
      verifier();
    } else if (retour === "erreur") {
      window.history.replaceState(null, "", window.location.pathname);
      setErreur("Le paiement n'a pas abouti. Vous pouvez réessayer.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verifier() {
    setEtape("verification");
    try {
      const res = await fetch("/api/espace-adherent/adhesion-statut", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json();
      if (data.paid) {
        await onPaid();
      } else {
        setEtape("paiement");
      }
    } catch {
      setEtape("paiement");
    }
  }

  async function demarrer() {
    setErreur("");
    if (choix === "libre" && montant < MONTANT_LIBRE_MIN) {
      setErreur(`Le montant libre est de ${MONTANT_LIBRE_MIN} € minimum.`);
      return;
    }
    setEnvoi(true);
    try {
      const res = await fetch("/api/espace-adherent/adherer", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ amountEuros: montant }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Une erreur est survenue.");
      setRedirectUrl(data.redirectUrl);
      setEtape("paiement");
      // HelloAsso interdit l'affichage en iframe : on quitte le site le temps
      // du paiement, le retour est assuré par returnUrl.
      window.location.href = data.redirectUrl;
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  }

  if (etape === "paiement" && redirectUrl) {
    return (
      <div>
        <button
          onClick={() => setEtape("choix")}
          className="text-sm text-slate-500 mb-3"
        >
          ← Choisir une autre formule
        </button>
        <div className="border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
          <p className="mb-3">Redirection vers le paiement sécurisé HelloAsso...</p>
          <a
            href={redirectUrl}
            className="inline-block bg-sou-blue text-white font-semibold px-5 py-2.5 rounded-full"
          >
            Continuer vers le paiement
          </a>
          <p className="mt-3 text-xs text-slate-400">
            Si rien ne se passe, cliquez sur le bouton ci-dessus.
          </p>
        </div>
      </div>
    );
  }

  if (etape === "verification") {
    return (
      <div className="text-sm text-slate-600">
        <p className="mb-3">Vérification du paiement en cours...</p>
        <button
          onClick={verifier}
          className="bg-sou-blue text-white text-sm font-semibold px-4 py-2 rounded-full"
        >
          Vérifier à nouveau
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="grid sm:grid-cols-3 gap-3 mb-3">
        {TARIFS_ADHESION.map((t) => (
          <button
            key={t.id}
            onClick={() => setChoix(t.id)}
            className={`border rounded-xl p-4 text-left transition-colors ${
              choix === t.id ? "border-sou-blue bg-sou-blue/5" : "border-slate-200"
            }`}
          >
            <p className="font-semibold text-slate-800">{t.label}</p>
            <p className="text-sou-blue font-bold mt-1">{t.montant} €</p>
          </button>
        ))}
      </div>
      <button
        onClick={() => setChoix("libre")}
        className={`w-full border rounded-xl p-4 text-left mb-4 transition-colors ${
          choix === "libre" ? "border-sou-blue bg-sou-blue/5" : "border-slate-200"
        }`}
      >
        <p className="font-semibold text-slate-800">Montant libre</p>
        {choix === "libre" && (
          <input
            type="number"
            min={MONTANT_LIBRE_MIN}
            step="1"
            autoFocus
            placeholder={`${MONTANT_LIBRE_MIN} € minimum`}
            value={montantLibre}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setMontantLibre(e.target.value)}
            className="mt-2 border border-slate-300 rounded-lg px-3 py-2 text-sm w-40"
          />
        )}
        {choix !== "libre" && (
          <p className="text-slate-400 text-sm mt-1">À partir de {MONTANT_LIBRE_MIN} €</p>
        )}
      </button>

      {erreur && <p className="text-sm text-red-600 mb-3">{erreur}</p>}

      <button
        onClick={demarrer}
        disabled={envoi}
        className="bg-sou-blue text-white font-semibold px-5 py-2.5 rounded-full hover:bg-sou-gold transition-colors text-sm disabled:opacity-50"
      >
        {envoi ? "Préparation du paiement..." : `Payer ${montant ? montant + " €" : ""}`}
      </button>
      <p className="text-xs text-slate-400 mt-2">Paiement sécurisé HelloAsso.</p>
      <AvertissementHelloAsso className="mt-2" />
    </div>
  );
}

const CATEGORIES_REMBOURSEMENT = [
  { value: "manifestation", label: "Manifestation" },
  { value: "investissement", label: "Investissement général" },
  { value: "fonctionnement", label: "Frais de fonctionnement" },
  { value: "autre", label: "Autre" },
];

const STATUTS_REMBOURSEMENT = {
  pending: { label: "En attente", classe: "bg-amber-50 text-amber-700" },
  reimbursed: { label: "Remboursé", classe: "bg-green-50 text-green-700" },
  refused: { label: "Refusé", classe: "bg-red-50 text-red-700" },
};

function fichierEnDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Formulaire de demande de remboursement (frais engagés pour une
// manifestation, un investissement général, un frais de fonctionnement, ou
// autre) + historique des demandes déjà déposées. Le statut "Remboursé"
// n'apparaît que lorsque le bureau l'a lui-même indiqué dans le back-office.
// Factures émises par le Sou à la famille (achat d'un sapin, de repas…),
// téléchargeables en PDF. Rien ne s'affiche s'il n'y en a aucune.
function MesFactures({ accessToken }) {
  const [factures, setFactures] = useState([]);
  useEffect(() => {
    if (!accessToken) return;
    fetch("/api/espace-adherent/factures", { headers: { Authorization: `Bearer ${accessToken}` } })
      .then((r) => (r.ok ? r.json() : { factures: [] }))
      .then((d) => setFactures(d.factures || []))
      .catch(() => {});
  }, [accessToken]);
  if (factures.length === 0) return null;
  return (
    <div className="border border-slate-200 rounded-xl p-6">
      <h2 className="font-semibold text-sou-blue mb-3">Mes factures</h2>
      <ul className="divide-y divide-slate-100">
        {factures.map((f) => (
          <li key={f.id} className="py-3 flex justify-between items-center gap-4 text-sm">
            <div>
              <p className="text-slate-700">{f.objet}</p>
              <p className="text-slate-400 text-xs mt-0.5">
                {f.numero_complet} — {f.date_facture.split("-").reverse().join("/")}
              </p>
            </div>
            <span className="whitespace-nowrap font-medium text-slate-700">{(f.montant_cents / 100).toFixed(2).replace(".", ",")} €</span>
            <button
              onClick={() => telechargerAvecJeton(`/api/espace-adherent/factures/${f.id}/pdf`, accessToken, `${f.numero_complet}.pdf`).catch((e) => alert(e.message || "Téléchargement impossible."))}
              className="text-sou-blue underline text-xs whitespace-nowrap"
            >
              Télécharger (PDF)
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MesRemboursements({ accessToken }) {
  const [demandes, setDemandes] = useState([]);
  const [totalDu, setTotalDu] = useState(0);
  const [manifestations, setManifestations] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [category, setCategory] = useState("manifestation");
  const [evenementId, setEvenementId] = useState("");
  const [description, setDescription] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [amount, setAmount] = useState("");
  const [factureFile, setFactureFile] = useState(null);
  const [ribFile, setRibFile] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [succes, setSucces] = useState("");

  function recharger() {
    fetch("/api/remboursements", { headers: { Authorization: `Bearer ${accessToken}` } })
      .then((r) => r.json())
      .then((data) => {
        setDemandes(data.demandes || []);
        setTotalDu(data.totalARembourserCents || 0);
        setManifestations(data.manifestations || []);
        if (!evenementId && data.manifestations?.[0]) {
          setEvenementId(data.manifestations[0].id);
        }
      })
      .finally(() => setChargement(false));
  }

  useEffect(() => {
    recharger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  async function handleSubmit(e) {
    e.preventDefault();
    setErreur("");
    setSucces("");

    if (!factureFile) {
      setErreur("La facture est obligatoire.");
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setErreur("Indiquez un montant.");
      return;
    }

    if (category === "manifestation" && !evenementId) {
      setErreur("Choisissez la manifestation concernée.");
      return;
    }

    setEnvoi(true);
    try {
      const invoiceDataUrl = await fichierEnDataUrl(factureFile);
      const ribDataUrl = ribFile ? await fichierEnDataUrl(ribFile) : null;

      const corps = {
        category,
        evenementId: category === "manifestation" ? evenementId : null,
        description: description.trim() || null,
        supplierName: supplierName.trim() || null,
        amount,
        invoiceDataUrl,
        ribDataUrl,
      };
      const envoyer = async (c) => {
        const r = await fetch("/api/remboursements", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify(c),
        });
        const d = await r.json().catch(() => ({}));
        return { r, d };
      };

      let { r: res, d: data } = await envoyer(corps);

      // Doublon possible détecté côté serveur (même prestataire, même
      // montant, demande déjà en cours) : on demande confirmation avant de
      // renvoyer en forçant.
      if (res.status === 409 && data.doublonPossible) {
        if (window.confirm(`${data.message}\n\nEnvoyer quand même cette demande ?`)) {
          ({ r: res, d: data } = await envoyer({ ...corps, ignorerDoublon: true }));
        } else {
          setEnvoi(false);
          return;
        }
      }

      if (!res.ok) throw new Error(data.error || "Une erreur est survenue.");

      setSucces("Votre demande a bien été envoyée.");
      setDescription("");
      setSupplierName("");
      setAmount("");
      setFactureFile(null);
      setRibFile(null);
      recharger();
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="border border-slate-200 rounded-xl p-6">
      <h2 className="font-semibold text-sou-blue mb-1">Mes remboursements</h2>
      <p className="text-sm text-slate-500 mb-5">
        Vous avez avancé des frais pour l&apos;association ? Déposez votre facture ici, le bureau
        traite ensuite la demande et le statut se met à jour ci-dessous.
      </p>

      <form onSubmit={handleSubmit} className="space-y-3 mb-6">
        <div>
          <label className="text-xs font-semibold text-slate-500">Catégorie</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
          >
            {CATEGORIES_REMBOURSEMENT.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        {category === "manifestation" && (
          <div>
            <label className="text-xs font-semibold text-slate-500">Manifestation</label>
            <select
              value={evenementId}
              onChange={(e) => setEvenementId(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              {manifestations.length === 0 && <option value="">—</option>}
              {manifestations.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.nom}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="text-xs font-semibold text-slate-500">
            Prestataire / émetteur de la facture (facultatif)
          </label>
          <input
            value={supplierName}
            onChange={(e) => setSupplierName(e.target.value)}
            placeholder="Ex : Boucherie Dupont, Promocash…"
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-500">
            Détail {category === "autre" ? "" : "(facultatif)"}
          </label>
          <input
            required={category === "autre"}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex : Achat de gobelets réutilisables"
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-500">Montant</label>
          <div className="relative w-32">
            <input
              required
              type="number"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full border border-slate-300 rounded-lg pl-3 pr-7 py-2 text-sm"
            />
            <span className="absolute inset-y-0 right-3 flex items-center text-slate-400 text-sm">€</span>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-500">Facture (photo ou PDF)</label>
          <input
            required
            type="file"
            accept="image/*,application/pdf"
            onChange={(e) => setFactureFile(e.target.files?.[0] || null)}
            className="block w-full text-sm"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-500">RIB (facultatif)</label>
          <input
            type="file"
            accept="image/*,application/pdf"
            onChange={(e) => setRibFile(e.target.files?.[0] || null)}
            className="block w-full text-sm"
          />
        </div>

        {erreur && <p className="text-sm text-red-600">{erreur}</p>}
        {succes && <p className="text-sm text-green-700">{succes}</p>}

        <button
          type="submit"
          disabled={envoi}
          className="bg-sou-blue text-white text-sm font-semibold px-5 py-2.5 rounded-full hover:bg-sou-gold transition-colors disabled:opacity-50"
        >
          {envoi ? "Envoi..." : "Envoyer la demande"}
        </button>
      </form>

      <div className="pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-medium text-slate-600">Historique</p>
          {totalDu > 0 && (
            <p className="text-sm font-semibold text-sou-blue">
              Total à vous rembourser : {(totalDu / 100).toFixed(2)} €
            </p>
          )}
        </div>
        {chargement ? (
          <p className="text-slate-500 text-sm">Chargement...</p>
        ) : demandes.length === 0 ? (
          <p className="text-slate-500 text-sm">Aucune demande pour le moment.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {demandes.map((d) => {
              const statut = STATUTS_REMBOURSEMENT[d.status] || STATUTS_REMBOURSEMENT.pending;
              const libelle =
                d.category === "manifestation"
                  ? d.event_name
                  : CATEGORIES_REMBOURSEMENT.find((c) => c.value === d.category)?.label;
              return (
                <li key={d.id} className="py-3 text-sm">
                  <div className="flex justify-between gap-4">
                    <div>
                      <p className="text-slate-700">
                        {libelle}
                        {d.origine === "bureau" && (
                          <span className="text-slate-400 text-xs"> · ajouté par le bureau</span>
                        )}
                      </p>
                      {d.supplier_name && (
                        <p className="text-slate-400 text-xs">Prestataire : {d.supplier_name}</p>
                      )}
                      {d.description && d.description !== libelle && (
                        <p className="text-slate-400 text-xs">{d.description}</p>
                      )}
                      <p className="text-slate-400 text-xs mt-0.5">{formatPurchaseDate(d.created_at)}</p>
                      {d.status === "refused" && d.admin_note && (
                        <p className="text-red-600 text-xs mt-1">Motif : {d.admin_note}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-medium text-slate-700">{(d.amount_cents / 100).toFixed(2)} €</p>
                      <span className={`text-xs font-semibold px-2 py-1 rounded-full ${statut.classe}`}>
                        {statut.label}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function EspaceAdherentPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [family, setFamily] = useState(null);
  const [parents, setParents] = useState([]);
  const [children, setChildren] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [error, setError] = useState("");
  const [accessToken, setAccessToken] = useState(null);
  const [userEmail, setUserEmail] = useState("");
  const [estAdmin, setEstAdmin] = useState(false);
  const [estPartenaire, setEstPartenaire] = useState(false);
  const [creneauxBenevoles, setCreneauxBenevoles] = useState([]);
  // Filet de sécurité : on ne relance la revérification d'une cotisation
  // "en attente" qu'une seule fois par chargement de page (jamais en rafale).
  const reverifAdhesionFaite = useRef(false);

  async function fetchFamilyData(supabase) {
    const [familyRes, parentsRes, childrenRes, purchasesRes, membershipRes] = await Promise.all([
      supabase.from("families").select("*").maybeSingle(),
      supabase.from("parents").select("*").order("first_name"),
      supabase
        .from("children")
        .select("*")
        .eq("school_year", currentSchoolYear())
        .order("first_name"),
      supabase
        .from("purchases")
        .select("*")
        .order("purchased_at", { ascending: false }),
      supabase
        .from("memberships")
        .select("*")
        .order("school_year", { ascending: false }),
    ]);

    if (familyRes.error) setError(familyRes.error.message);

    setFamily(familyRes.data);
    setParents(parentsRes.data || []);
    setChildren(childrenRes.data || []);
    setPurchases(purchasesRes.data || []);
    setMemberships(membershipRes.data || []);

    return membershipRes.data || [];
  }

  // Le retour de paiement HelloAsso (?adhesion=retour) est le seul mécanisme
  // qui écrivait `paid_at` sur une cotisation payée en ligne : si le navigateur
  // est fermé trop tôt, ou l'onglet perdu, la cotisation reste "en attente"
  // pour toujours alors que l'argent est bien encaissé. Ici, à chaque
  // chargement de l'espace, si une cotisation a un paiement HelloAsso lancé
  // (`helloasso_payment_id`) mais pas de `paid_at`, on redemande UNE fois à
  // HelloAsso où en est le paiement. Une cotisation déjà `paid_at` (y compris
  // encaissée à la main par le bureau) n'est jamais touchée : la route ne
  // revérifie que les lignes `paid_at IS NULL`.
  async function reverifierAdhesionEnAttente(membershipsData, token) {
    if (reverifAdhesionFaite.current) return false;
    const aUnPaiementEnAttente = (membershipsData || []).some(
      (m) => !m.paid_at && m.helloasso_payment_id
    );
    if (!aUnPaiementEnAttente) return false;

    reverifAdhesionFaite.current = true;
    try {
      const res = await fetch("/api/espace-adherent/adhesion-statut", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      return Boolean(data?.paid);
    } catch {
      return false;
    }
  }

  useEffect(() => {
    const supabase = createClient();

    async function load() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        router.replace("/connexion");
        return;
      }

      setAccessToken(session.access_token);
      setUserEmail(session.user?.email || "");

      // Les membres du bureau voient un accès au back-office.
      fetch("/api/admin/moi", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
        .then(async (r) => {
          setEstAdmin(r.ok);
          if (r.ok) setEstPartenaire(!!(await r.json().catch(() => ({}))).estPartenaire);
        })
        .catch(() => setEstAdmin(false));

      fetch("/api/benevoles/mes-inscriptions", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
        .then((r) => r.json())
        .then((d) => setCreneauxBenevoles(d.inscriptions || []))
        .catch(() => setCreneauxBenevoles([]));

      const membershipsData = await fetchFamilyData(supabase);

      // Filet de sécurité contre un retour de paiement raté (voir plus haut).
      // Marche que la famille soit déjà affichée adhérente ou non.
      const cotisationConfirmee = await reverifierAdhesionEnAttente(
        membershipsData,
        session.access_token
      );
      if (cotisationConfirmee) {
        await fetchFamilyData(supabase);
      }

      setLoading(false);
    }

    load();
  }, [router]);

  async function seDesinscrire(id) {
    if (!confirm("Vous désinscrire de ce créneau ?")) return;
    await fetch(`/api/benevoles/mes-inscriptions/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    setCreneauxBenevoles((prev) => prev.filter((c) => c.id !== id));
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/connexion");
  }

  if (loading) {
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center text-slate-500">
        Chargement de votre espace...
      </section>
    );
  }

  const moi = parents.find((p) => p.email === userEmail);
  const nomAdherent = moi
    ? `${moi.first_name || ""} ${moi.last_name || ""}`.trim()
    : "";
  const anneeEnCours = currentSchoolYear();
  const adhesionEnCours = findCurrentMembership(memberships);
  const isAdherent = isMembershipValid(adhesionEnCours);
  // Historique des adhésions : on masque les lignes d'années révolues qui
  // n'ont jamais reçu de `paid_at`. L'état réel des cotisations des années
  // passées n'a jamais été importé en base : une telle ligne ne veut pas
  // dire « paiement en attente », seulement « statut inconnu » — sans
  // intérêt pour la famille et trompeur. On garde en revanche toute
  // cotisation payée (historique légitime) et l'année en cours même
  // impayée (cas d'un paiement en ligne encore en cours de confirmation).
  const adhesionsAffichees = memberships.filter(
    (m) => m.paid_at || m.school_year === anneeEnCours
  );
  const purchasesTotal = purchases.reduce(
    (sum, p) => sum + (p.amount != null ? Number(p.amount) : 0),
    0
  );

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-14">
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-3xl font-bold text-sou-blue">Mon espace famille</h1>
        <div className="flex items-center gap-4">
          {estPartenaire && (
            <a href="/partenaire" className="text-sm font-semibold text-sou-blue hover:text-sou-gold">
              Espace partenaire →
            </a>
          )}
          {estAdmin && (
            <a
              href="/admin"
              className="text-sm font-semibold text-sou-blue hover:text-sou-gold"
            >
              Back-office →
            </a>
          )}
          <button
            onClick={handleLogout}
            className="text-sm text-slate-500 hover:text-sou-blue underline"
          >
            Se déconnecter
          </button>
        </div>
      </div>

      {error && <p className="text-red-600 text-sm mb-6">{error}</p>}

      {!family && !error && (
        <CompleterProfilForm
          accessToken={accessToken}
          onDone={async () => {
            setLoading(true);
            const supabase = createClient();
            await fetchFamilyData(supabase);
            setLoading(false);
          }}
        />
      )}

      {family && (
        <div className="space-y-8">
          <div className="border border-slate-200 rounded-xl p-6">
            <h2 className="font-semibold text-sou-blue mb-3">Statut d'adhésion</h2>
            {isAdherent ? (
              <p className="text-green-700 font-medium">
                ✓ Famille adhérente pour l'année scolaire {anneeEnCours}
              </p>
            ) : (
              <div>
                <p className="text-slate-600 mb-4">
                  Vous n'êtes pas encore adhérent pour l'année scolaire{" "}
                  {anneeEnCours}.
                </p>
                <AdhesionPaiement
                  accessToken={accessToken}
                  onPaid={() => fetchFamilyData(createClient())}
                />
              </div>
            )}
            {adhesionsAffichees.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-100">
                <p className="text-sm font-medium text-slate-600 mb-2">
                  Historique des adhésions
                </p>
                <ul className="divide-y divide-slate-100">
                  {adhesionsAffichees.map((m) => (
                    <li key={m.id} className="py-2 flex justify-between text-sm">
                      <span className="text-slate-700">
                        {m.school_year}
                        {m.paid_at ? (
                          <span className="text-slate-400 text-xs ml-2">
                            payée le {formatPurchaseDate(m.paid_at)}
                          </span>
                        ) : (
                          <span className="text-amber-600 text-xs ml-2">
                            en attente de paiement
                          </span>
                        )}
                      </span>
                      <span className="text-slate-600 whitespace-nowrap">
                        {m.amount != null ? `${Number(m.amount).toFixed(2)} €` : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {/* Rassure la famille qui vient de payer en ligne : le retour de
                paiement HelloAsso peut tarder (webhook, navigateur fermé trop
                tôt...). On n'affiche ce mot que pour un vrai paiement en ligne
                lancé cette année (helloasso_payment_id posé), jamais pour un
                simple reliquat d'import d'année passée. */}
            {memberships.some(
              (m) =>
                !m.paid_at &&
                m.helloasso_payment_id &&
                m.school_year === anneeEnCours
            ) && (
              <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <p className="font-semibold">
                  Une cotisation est en attente de confirmation
                </p>
                <p className="mt-1">
                  Si vous venez de payer, la confirmation par HelloAsso peut
                  prendre quelques minutes. Cette page se mettra à jour ensuite :
                  revenez y jeter un œil dans un moment, ou rafraîchissez-la.
                </p>
                <p className="mt-1">
                  Si le statut n&apos;a pas changé au bout de 24 h, ou si vous
                  n&apos;êtes pas allé jusqu&apos;au bout du paiement,{" "}
                  <a href="/contact" className="underline font-medium">
                    contactez-nous
                  </a>{" "}
                  : nous vérifierons avec vous.
                </p>
              </div>
            )}
          </div>

          {isAdherent && adhesionEnCours && (
            <CarteAdhesion
              membership={adhesionEnCours}
              family={family}
              parents={parents}
              anneeEnCours={anneeEnCours}
            />
          )}

          <div className="border border-slate-200 rounded-xl p-6">
            <h2 className="font-semibold text-sou-blue mb-3">Parents</h2>
            {parents.length === 0 ? (
              <p className="text-slate-500 text-sm">Aucun parent enregistré pour le moment.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {parents.map((parent) => (
                  <li key={parent.id} className="py-2 text-sm">
                    <div className="flex justify-between">
                      <span>
                        {parent.first_name} {parent.last_name}
                      </span>
                      <span
                        className={
                          isAdherent ? "text-green-700 font-medium" : "text-slate-500"
                        }
                      >
                        {isAdherent ? "Adhérent" : "Non adhérent"}
                      </span>
                    </div>
                    <div className="text-slate-500">
                      {parent.email}
                      {parent.phone ? ` — ${parent.phone}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl p-6">
            <h2 className="font-semibold text-sou-blue mb-3">
              Mes enfants scolarisés
            </h2>
            {children.length === 0 ? (
              <p className="text-slate-500 text-sm">Aucun enfant enregistré pour le moment.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {children.map((child) => (
                  <li key={child.id} className="py-2 flex justify-between text-sm">
                    <span>
                      {child.first_name} {child.last_name}
                    </span>
                    <span className="text-slate-500">
                      {child.class_level}
                      {(() => {
                        const enseignant = enseignantDuNiveau(child.class_level) || child.teacher_name;
                        return enseignant ? ` — ${enseignant}` : "";
                      })()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl p-6">
            <h2 className="font-semibold text-sou-blue mb-3">
              Historique de mes achats
            </h2>
            {purchases.length === 0 ? (
              <p className="text-slate-500 text-sm">
                Aucun achat enregistré pour le moment. Vos participations aux
                manifestations (loto, vide-greniers, ventes...) apparaîtront ici.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-slate-100">
                  {purchases.map((p) => (
                    <li key={p.id} className="py-3 flex justify-between gap-4 text-sm">
                      <div>
                        <p className="text-slate-700">{p.label}</p>
                        <p className="text-slate-400 text-xs mt-0.5">
                          {formatPurchaseDate(p.purchased_at)}
                          {p.school_year ? ` — ${p.school_year}` : ""}
                          {p.payment_method ? ` — ${PAYMENT_LABELS[p.payment_method] || p.payment_method}` : ""}
                        </p>
                      </div>
                      <span className="whitespace-nowrap font-medium text-slate-700">
                        {p.amount != null ? `${Number(p.amount).toFixed(2)} €` : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-between pt-3 mt-1 border-t border-slate-200 text-sm font-semibold text-sou-blue">
                  <span>Total</span>
                  <span>{purchasesTotal.toFixed(2)} €</span>
                </div>
              </>
            )}
          </div>

          <MesFactures accessToken={accessToken} />

          <MesRemboursements accessToken={accessToken} />

          <div className="border border-slate-200 rounded-xl p-6">
            <h2 className="font-semibold text-sou-blue mb-3">Mes créneaux bénévoles</h2>
            {creneauxBenevoles.length === 0 ? (
              <p className="text-slate-500 text-sm">
                Aucune inscription pour le moment. Voir les{" "}
                <a href="/benevoles" className="text-sou-blue underline">
                  créneaux à pourvoir
                </a>
                .
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {creneauxBenevoles.map((c) => (
                  <li key={c.id} className="py-2 flex justify-between items-center gap-4 text-sm">
                    <div>
                      <p className="text-slate-700">
                        {c.evenementNom} — {c.atelierNom}
                      </p>
                      <p className="text-slate-400 text-xs mt-0.5">{formatCreneauBenevole(c.debut, c.fin)}</p>
                    </div>
                    <button onClick={() => seDesinscrire(c.id)} className="text-red-600 text-xs shrink-0">
                      Se désinscrire
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl p-6">
            <h2 className="font-semibold text-sou-blue mb-3">Coordonnées</h2>
            <p className="text-sm text-slate-600">
              {family.address_line}
              {family.address_line && <br />}
              {family.postal_code} {family.city}
            </p>
          </div>

          <div className="border border-slate-200 rounded-xl p-6">
            <h2 className="font-semibold text-sou-blue mb-1">
              Nous contacter
            </h2>
            <p className="text-sm text-slate-500 mb-5">
              Une question, une remarque, une envie de donner un coup de main ?
              Écrivez-nous directement, nous vous répondons par e-mail.
            </p>
            <FormulaireContact
              defaultName={nomAdherent}
              defaultEmail={userEmail}
              locked={Boolean(nomAdherent && userEmail)}
              context="espace-adherent"
              accessToken={accessToken}
              compact
            />
          </div>
        </div>
      )}
    </section>
  );
}

function CompleterProfilForm({ accessToken, onDone }) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [addressLine, setAddressLine] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [city, setCity] = useState("");
  const [children, setChildren] = useState([{ ...EMPTY_CHILD }]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  function updateChild(index, field, value) {
    setChildren((prev) =>
      prev.map((c, i) => (i === index ? { ...c, [field]: value } : c))
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setFormError("");

    const res = await fetch("/api/inscription-famille", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accessToken,
        firstName,
        lastName,
        phone,
        addressLine,
        postalCode,
        city,
        children,
      }),
    });

    const result = await res.json();

    if (!res.ok) {
      setFormError(result.error || "Une erreur est survenue.");
      setSubmitting(false);
      return;
    }

    onDone();
  }

  return (
    <div className="border border-slate-200 rounded-xl p-6">
      <h2 className="font-semibold text-sou-blue mb-1">Compléter mon profil famille</h2>
      <p className="text-sm text-slate-500 mb-6">
        Merci de renseigner vos coordonnées et vos enfants scolarisés pour
        activer votre espace.
      </p>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <input placeholder="Prénom" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="border border-slate-300 rounded-lg px-4 py-2" />
          <input placeholder="Nom" value={lastName} onChange={(e) => setLastName(e.target.value)} className="border border-slate-300 rounded-lg px-4 py-2" />
          <input placeholder="Téléphone" value={phone} onChange={(e) => setPhone(e.target.value)} className="border border-slate-300 rounded-lg px-4 py-2" />
          <input placeholder="Adresse" value={addressLine} onChange={(e) => setAddressLine(e.target.value)} className="border border-slate-300 rounded-lg px-4 py-2" />
          <input placeholder="Code postal" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} className="border border-slate-300 rounded-lg px-4 py-2" />
          <input placeholder="Ville" value={city} onChange={(e) => setCity(e.target.value)} className="border border-slate-300 rounded-lg px-4 py-2" />
        </div>
        <div className="space-y-3">
          <p className="text-sm font-medium text-slate-600">Enfants scolarisés</p>
          {children.map((child, i) => (
            <div key={i} className="grid gap-3 sm:grid-cols-2 border border-slate-100 rounded-lg p-3">
              <input placeholder="Prénom" value={child.firstName} onChange={(e) => updateChild(i, "firstName", e.target.value)} className="border border-slate-300 rounded-lg px-4 py-2" />
              <input placeholder="Nom" value={child.lastName} onChange={(e) => updateChild(i, "lastName", e.target.value)} className="border border-slate-300 rounded-lg px-4 py-2" />
              <input placeholder="Classe" value={child.classLevel} onChange={(e) => updateChild(i, "classLevel", e.target.value)} className="border border-slate-300 rounded-lg px-4 py-2" />
              <input placeholder="Nom du maître / de la maîtresse" value={child.teacherName} onChange={(e) => updateChild(i, "teacherName", e.target.value)} className="border border-slate-300 rounded-lg px-4 py-2" />
            </div>
          ))}
          <button
            type="button"
            onClick={() => setChildren((prev) => [...prev, { ...EMPTY_CHILD }])}
            className="text-sm text-sou-blue underline"
          >
            + Ajouter un enfant
          </button>
        </div>
        {formError && <p className="text-red-600 text-sm">{formError}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="bg-sou-blue text-white font-semibold px-6 py-2.5 rounded-full hover:bg-sou-gold transition-colors disabled:opacity-60"
        >
          {submitting ? "Enregistrement..." : "Enregistrer"}
        </button>
      </form>
    </div>
  );
}


function CarteAdhesion({ membership, family, parents, anneeEnCours }) {
  const [qrDataUrl, setQrDataUrl] = useState("");

  useEffect(() => {
    if (!membership?.qr_code_token) return;
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/verifier-adhesion/${membership.qr_code_token}`;
    QRCode.toDataURL(url, { width: 320, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [membership]);

  const nomFamille =
    parents && parents.length > 0
      ? parents.map((p) => `${p.first_name || ""} ${p.last_name || ""}`.trim()).filter(Boolean).join(" & ") || "Famille adhérente"
      : "Famille adhérente";

  return (
    <div className="rounded-xl overflow-hidden border border-sou-blue/20">
      <div className="bg-sou-blue text-white px-6 py-4">
        <p className="text-xs uppercase tracking-wide text-white/70">
          Carte d&apos;adhésion
        </p>
        <p className="text-lg font-bold">Sou des Écoles Montmerle-Lurcy</p>
      </div>
      <div className="p-6 flex flex-col sm:flex-row gap-6 items-center">
        <div className="flex-1 text-center sm:text-left">
          <p className="text-xl font-bold text-sou-blue">{nomFamille}</p>
          <p className="text-slate-600 text-sm mt-1">
            {family?.postal_code} {family?.city}
          </p>
          <p className="mt-4 inline-block bg-green-50 text-green-700 text-sm font-semibold px-3 py-1.5 rounded-full">
            ✓ À jour — année {anneeEnCours}
          </p>
          <p className="text-xs text-slate-400 mt-3">
            Valable jusqu&apos;au 31 août {anneeEnCours.split("-")[1]}
          </p>
        </div>
        {qrDataUrl && (
          <div className="text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrDataUrl}
              alt="QR code de la carte d'adhésion"
              className="w-40 h-40"
            />
            <p className="text-xs text-slate-400 mt-1">
              À présenter chez les partenaires participants et lors de nos manifestations
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
