import { signJwt } from "../../lib/jwt.js";
import { ApiError } from "../../lib/ApiError.js";
import { isUniqueConstraintViolation } from "../../lib/prismaErrors.js";
import { normalizeEmail } from "../../lib/email.js";
import { ROLES, type RoleName } from "../../lib/roles.js";
import { sessionRepository } from "../auth/session.repository.js";
import { usersRepository } from "../users/users.repository.js";
import { rolesRepository } from "../roles/roles.repository.js";
import { issueVerificationEmail, toSafeUser } from "../auth/auth.service.js";
import { logger } from "../../lib/logger.js";
import {
  exchangeFacebookCode,
  exchangeGoogleCode,
  type OAuthProfile,
} from "./oauth-providers.js";
import { recordConsents } from "../users/account-data.service.js";

type Provider = "google" | "facebook";

// OAuth providers here only expose a single display name (no separate
// given_name/family_name capture) — split on the first space, falling back
// to using the whole name as both parts for single-word names.
function splitName(fullName: string): { firstName: string; lastName: string } {
  const trimmed = fullName.trim();
  const spaceIndex = trimmed.indexOf(" ");
  if (spaceIndex === -1) {
    return { firstName: trimmed, lastName: trimmed };
  }
  return {
    firstName: trimmed.slice(0, spaceIndex),
    lastName: trimmed.slice(spaceIndex + 1).trim() || trimmed.slice(0, spaceIndex),
  };
}

type ExistingUser = NonNullable<Awaited<ReturnType<typeof usersRepository.findByEmail>>>;

// Refuse to silently link this OAuth identity onto an existing
// password-protected account just because the email matches — without this,
// anyone who can obtain a Google/Facebook account under the victim's email
// address (the two providers don't verify email with equal rigor; see
// oauth-providers.ts's comment on Facebook) would gain a permanent,
// password-free way into an account the real owner believed was
// password-secured. Passwordless accounts (created by a *different* OAuth
// provider, no password ever set) are still linked automatically — that
// account's trust model was already OAuth-based from creation, so this isn't
// a regression for it. There's no self-service "link my Google/Facebook"
// flow for the legitimate case yet — a user who legitimately owns both just
// logs in with their password instead (see oauth.controller.ts's distinct
// redirect for this case, and LoginForm.tsx's matching message).
//
// Facebook never auto-links at all: it gives no "email verified" signal (see
// oauth-providers.ts), so a Facebook identity merely CLAIMING the email of an
// existing passwordless (Google-created) account would otherwise be handed
// that account. Google does verify, so it keeps linking passwordless ones.
function resolveOAuthEmailMatch(existingByEmail: ExistingUser, profile: OAuthProfile, provider: Provider) {
  if (existingByEmail.passwordHash) {
    throw new ApiError(409, "OAUTH_EMAIL_HAS_PASSWORD");
  }
  if (provider === "facebook") {
    throw new ApiError(409, "OAUTH_EMAIL_EXISTS");
  }
  return provider === "google"
    ? usersRepository.linkGoogleId(existingByEmail.id, profile.providerId)
    : usersRepository.linkFacebookId(existingByEmail.id, profile.providerId);
}

async function findOrCreateOAuthUser(
  profile: OAuthProfile,
  provider: Provider,
  meta: { ipAddress: string | null; userAgent: string | null },
) {
  const existingByProvider =
    provider === "google"
      ? await usersRepository.findByGoogleId(profile.providerId)
      : await usersRepository.findByFacebookId(profile.providerId);
  if (existingByProvider) return existingByProvider;

  // Normalized the same way as emailSchema (lib/email.ts) validates
  // password-registered addresses — otherwise a provider handing back
  // different casing than the victim registered with (nothing stops that;
  // providers don't normalize case for you) would slip past the
  // password-account link guard below and past User.email's case-sensitive
  // unique constraint, creating a second account for the same mailbox.
  const email = normalizeEmail(profile.email);

  const existingByEmail = await usersRepository.findByEmail(email);
  if (existingByEmail) {
    return resolveOAuthEmailMatch(existingByEmail, profile, provider);
  }

  const userRole = await rolesRepository.findByName(ROLES.USER);
  if (!userRole) {
    throw new ApiError(500, "Default role is not configured");
  }

  try {
    const created = await usersRepository.createOAuthUser({
      email,
      ...splitName(profile.name),
      roleId: userRole.id,
      ...(provider === "google"
        ? { googleId: profile.providerId }
        : { facebookId: profile.providerId }),
    });
    // The OAuth buttons carry the "by continuing you agree…" notice.
    await recordConsents(created.id, "OAUTH_NOTICE", meta);
    // Facebook accounts start unverified (users.repository.ts's
    // createOAuthUser) — mail the owner the confirm link, same as a
    // password registration. Fire-and-forget, like registerUser's.
    if (provider === "facebook") {
      issueVerificationEmail(created.id, created.email).catch((err) => {
        logger.error({ err, userId: created.id }, "Failed to send verification email");
      });
    }
    return created;
  } catch (err) {
    // Two near-simultaneous requests can both pass the checks above before
    // either commits (e.g. a double-clicked "Sign in with Google" opening
    // two tabs, or this OAuth signup racing a password registration for the
    // same brand-new email) — recover by re-resolving against whichever
    // request actually won, instead of surfacing a raw 500.
    const providerIdField = provider === "google" ? "googleId" : "facebookId";
    if (isUniqueConstraintViolation(err, providerIdField)) {
      // Same account, same provider identity — the other request just
      // created exactly what this one was trying to create; return it
      // (same double-click safety net as compare.service.ts's
      // addProductToCompare).
      const winner =
        provider === "google"
          ? await usersRepository.findByGoogleId(profile.providerId)
          : await usersRepository.findByFacebookId(profile.providerId);
      if (winner) return winner;
    } else if (isUniqueConstraintViolation(err, "email")) {
      // A different registration (password, or the other OAuth provider)
      // claimed this email in the meantime — re-run the same email-match
      // decision against whatever's actually there now, instead of blindly
      // retrying the insert.
      const winner = await usersRepository.findByEmail(email);
      if (winner) return resolveOAuthEmailMatch(winner, profile, provider);
    }
    throw err;
  }
}

async function completeOAuthLogin(
  profile: OAuthProfile,
  provider: Provider,
  ipAddress: string | null,
  userAgent: string | null,
) {
  const user = await findOrCreateOAuthUser(profile, provider, { ipAddress, userAgent });
  const session = await sessionRepository.create(user.id, { ipAddress, userAgent });
  const token = await signJwt({
    sub: user.id,
    role: user.role.name as RoleName,
    loginAt: Date.now(),
    tokenVersion: user.tokenVersion,
    sessionId: session.id,
  });
  return { user: toSafeUser(user), token };
}

export async function loginWithGoogle(
  code: string,
  ipAddress: string | null,
  userAgent: string | null,
) {
  const profile = await exchangeGoogleCode(code);
  return completeOAuthLogin(profile, "google", ipAddress, userAgent);
}

export async function loginWithFacebook(
  code: string,
  ipAddress: string | null,
  userAgent: string | null,
) {
  const profile = await exchangeFacebookCode(code);
  return completeOAuthLogin(profile, "facebook", ipAddress, userAgent);
}
