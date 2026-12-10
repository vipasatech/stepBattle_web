import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Apple, Smartphone, UserRound } from "lucide-react";
import { useParams } from "react-router-dom";

import styles from "./ProfileInvite.module.css";

/// Landing page for a shared StepBattle profile link, /u/:code.
///
/// The intent is that someone with the app installed never gets here: iOS
/// Universal Links and Android App Links should hand the URL straight to
/// the app (see deploy/well-known/ in the app repo for the two files that
/// make that work). This page is what the *rest* get — no app, or a
/// desktop browser — so its job is to say who shared the link and send
/// the visitor somewhere useful.
///
/// Neither handover is live yet; see DEEP_LINKS_LIVE below.
///
/// Known limitation, deliberate: after installing from here the store
/// does not carry the code through, so the new user lands on the app's
/// normal first screen rather than on this profile. Closing that gap
/// needs a deferred-deep-link service (Firebase Dynamic Links shut down
/// in Aug 2025), which is a separate decision. See
/// PROFILE_SHARE_DEEPLINK_PLAN.md in the app repo.

const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.stepbattle.stepbattle";

/// StepBattle is not on the App Store yet, so the iPhone route is the
/// public TestFlight link. Sending iPhone visitors to
/// apps.apple.com/app/id6836257537 lands them on "App Not Available",
/// which is what happened on 2026-12-10 the first time a link was shared.
/// Swap this back to the App Store URL on release.
const TESTFLIGHT_URL = "https://testflight.apple.com/join/QMyYXT2a";

/// Flip to true once BOTH handovers work, which turns the "open this link
/// again from your phone" line back on. Until then it is a false promise.
///   • iOS: needs the Associated Domains entitlement — build 54.
///   • Android: needs the real Play App Signing SHA-256 in
///     .well-known/assetlinks.json, still a placeholder.
const DEEP_LINKS_LIVE = false;

/// Delay before sending an Android phone to Google Play. Long enough to
/// read who shared the link, short enough not to feel stuck. Desktop never
/// auto-redirects, and neither does iPhone: TestFlight is a deliberate
/// choice to opt into a beta, not somewhere to be dropped unasked.
const REDIRECT_DELAY_MS = 1600;

function detectPlatform() {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  // iPadOS 13+ reports itself as a Mac; the touch-point check is the
  // standard way to tell a real Mac from an iPad.
  const isIpadOS =
    /Macintosh/.test(ua) &&
    typeof document !== "undefined" &&
    navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || isIpadOS) return "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}

export default function ProfileInvite() {
  const { code } = useParams();
  const [platform] = useState(detectPlatform);
  const [profile, setProfile] = useState(null);
  // Seeded from `code` so the no-code case needs no synchronous
  // setState inside the effect below (which cascades a render).
  const [lookupDone, setLookupDone] = useState(() => !code);
  const timerRef = useRef(null);

  const isAndroid = platform === "android";
  const storeUrl = isAndroid ? PLAY_STORE_URL : TESTFLIGHT_URL;
  const storeName = isAndroid ? "Google Play" : "TestFlight";
  const ctaLabel = isAndroid ? "Get StepBattle" : "Join the iPhone beta";
  const isMobile = platform === "ios" || platform === "android";
  // Derived rather than stored: it is exactly "we are on Android and the
  // lookup has settled", which is when the redirect timer is armed.
  const redirecting = isAndroid && lookupDone;

  // Who shared this? Best-effort — the page works without it.
  useEffect(() => {
    let cancelled = false;
    if (!code) return;
    fetch(`/api/profile-by-code?code=${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setProfile(data);
      })
      .catch(() => {
        // Network or endpoint failure degrades to the generic copy
        // rather than blocking the redirect that is the point of the page.
      })
      .finally(() => {
        if (!cancelled) setLookupDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  // Send Android to Google Play once the name has had a moment to land.
  // Waits for the lookup so the redirect does not yank the page away
  // mid-fetch; the lookup always settles, including on failure.
  useEffect(() => {
    if (!isAndroid || !lookupDone) return;
    timerRef.current = window.setTimeout(() => {
      // replace, not assign: Back should return the visitor to wherever
      // they tapped the link, not to this page redirecting them again.
      window.location.replace(storeUrl);
    }, REDIRECT_DELAY_MS);
    return () => window.clearTimeout(timerRef.current);
  }, [isAndroid, lookupDone, storeUrl]);

  const name = profile?.displayName?.trim();
  const heading = name ? `${name} invited you` : "You've been invited";
  const sub = name
    ? `Add ${name} on StepBattle and take them on.`
    : "Add them on StepBattle and take them on.";

  return (
    <main className={styles.page}>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={styles.card}
      >
        <div className={styles.avatarWrap}>
          {profile?.avatarUrl ? (
            <img
              className={styles.avatar}
              src={profile.avatarUrl}
              alt=""
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className={styles.avatarFallback}>
              <UserRound size={34} />
            </div>
          )}
        </div>

        <h1 className={styles.title}>{heading}</h1>
        <p className={styles.subtitle}>{sub}</p>

        {code && <div className={styles.code}>#{code.toUpperCase()}</div>}

        {isMobile ? (
          <>
            <a
              className={styles.cta}
              href={storeUrl}
              {...(isAndroid ? {} : { target: "_blank", rel: "noreferrer" })}
            >
              {isAndroid ? <Smartphone size={18} /> : <Apple size={18} />}
              <span>{ctaLabel}</span>
            </a>
            <p className={styles.note}>
              {redirecting
                ? `Taking you to ${storeName}…`
                : "\u00A0"}
            </p>
            <p className={styles.footnote}>
              {DEEP_LINKS_LIVE
                ? "Already have the app? Open this link again from your phone — it will jump straight to the profile."
                : `Already have the app? Search for #${code?.toUpperCase()} inside it to find them.`}
            </p>
          </>
        ) : (
          <>
            <p className={styles.note}>
              StepBattle is a phone app. Open this link on your phone, or
              grab it here:
            </p>
            <div className={styles.storeRow}>
              <a
                className={styles.storeBtn}
                href={TESTFLIGHT_URL}
                target="_blank"
                rel="noreferrer"
              >
                <Apple size={16} />
                <span>iPhone beta</span>
              </a>
              <a
                className={styles.storeBtn}
                href={PLAY_STORE_URL}
                target="_blank"
                rel="noreferrer"
              >
                <Smartphone size={16} />
                <span>Google Play</span>
              </a>
            </div>
            <p className={styles.footnote}>
              In the app, search for <strong>#{code?.toUpperCase()}</strong>{" "}
              to find them.
            </p>
          </>
        )}
      </motion.div>
    </main>
  );
}
