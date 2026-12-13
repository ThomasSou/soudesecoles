import { createAdminClient } from "./supabaseServerAdmin";

// Famille du parent connecté, déduite du jeton (jamais d'un identifiant
// envoyé par le navigateur).
export async function familleConnectee(request) {
  const jeton = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!jeton) return { error: "Non authentifié.", status: 401 };
  const admin = createAdminClient();
  const { data: u, error } = await admin.auth.getUser(jeton);
  if (error || !u?.user) return { error: "Session invalide.", status: 401 };
  const { data: parent } = await admin.from("parents").select("family_id").eq("auth_user_id", u.user.id).maybeSingle();
  if (!parent?.family_id) return { error: "Aucune famille rattachée à ce compte.", status: 400 };
  return { admin, familyId: parent.family_id };
}

