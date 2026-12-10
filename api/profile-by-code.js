import { supabaseAdmin } from "./_supabase-admin.js";

/// GET /api/profile-by-code?code=C6CSQ
///
/// Resolves a shared profile code to just enough to render the invite
/// landing page at /u/:code — a display name and an avatar.
///
/// ## Why this runs server-side
///
/// `profiles_public` is readable by signed-in app users, not by an
/// anonymous browser. The person opening a share link has, by definition,
/// no account yet. Rather than loosening RLS on a table the app depends
/// on, this endpoint reads with the service_role key and hands back a
/// deliberately minimal projection.
///
/// ## What it deliberately does not return
///
/// No user id, no email, no stats, no step data. The id in particular is
/// withheld so this cannot be used to harvest uuids for use elsewhere.
///
/// The name/avatar pair is the same thing any signed-up user already sees
/// by typing the code into friend search; the only delta is that this
/// needs no account. Codes are 5 chars from a 32-char alphabet (~33.5M),
/// so enumeration is expensive and yields only what a profile already
/// shows publicly — but it is a real surface, which is why the projection
/// is this narrow and the format check below is strict.

/// Same alphabet as UserModel.generateUserCode in the app: no ambiguous
/// characters (no 0/O, no 1/I). Anything else is rejected before it
/// reaches the database.
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/;

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // The app stores user_code WITH a leading '#', but '#' is the URL
  // fragment delimiter so the wire format drops it. Put it back here.
  // Mirrors ShareLinks in the Flutter app — keep the two in step.
  const raw = String(req.query.code ?? "")
    .trim()
    .replace(/^#/, "")
    .toUpperCase();

  if (!CODE_RE.test(raw)) {
    return res.status(400).json({ error: "bad_code" });
  }

  try {
    const sb = supabaseAdmin();
    const { data, error } = await sb
      .from("profiles_public")
      .select("display_name, preferred_name, avatar_url")
      .eq("user_code", `#${raw}`)
      .maybeSingle();

    if (error) {
      console.error("profile-by-code:query_failed", error.message);
      return res.status(500).json({ error: "server_error" });
    }
    if (!data) {
      // Cached briefly too, so a crawler hitting dead codes repeatedly
      // does not mean a database round trip every time.
      res.setHeader("Cache-Control", "public, max-age=60");
      return res.status(404).json({ error: "not_found" });
    }

    res.setHeader("Cache-Control", "public, max-age=300");
    return res.status(200).json({
      displayName: data.preferred_name || data.display_name || null,
      avatarUrl: data.avatar_url || null,
    });
  } catch (e) {
    console.error("profile-by-code:failed", e?.message ?? e);
    return res.status(500).json({ error: "server_error" });
  }
}
