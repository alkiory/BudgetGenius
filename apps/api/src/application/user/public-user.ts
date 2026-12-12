/**
 * @module public-user
 *
 * Allow-list projection of the `User` entity for HTTP responses.
 *
 * `users` carries two secrets that must never leave the server:
 *
 *   - `password`     — the bcrypt hash. Offline cracking material.
 *   - `refreshToken` — a hashed long-lived credential.
 *
 * Two surfaces used to return the raw entity: every `/auth/*` success
 * response (`login`, `signup`, `firebase-login`) and `GET /user/profile`
 * (which `useRestoreSession` consumes on every app boot). An allow-list
 * — instead of a `delete user.password` deny-list — means a future
 * sensitive column is private by default.
 */

import { User } from '@domain/user/user.entity';

export interface PublicUser {
  id: number;
  name: string;
  surname?: string;
  email: string;
  authProvider: 'email' | 'google';
  /**
   * Whether the account can sign in with email and password. A Google sign-in
   * starts without one, and the security form uses this flag to offer
   * "create a password" instead of "change the current password".
   */
  hasPassword: boolean;
  role: string;
  /** `/api/media/<file>` of the profile photo, or null when there is none. */
  imageUrl?: string | null;
  /**
   * Last delivery problem Resend reported (11.5). The profile shows a notice
   * while `emailBouncedAt` or `emailComplainedAt` is set, because mail that
   * never arrives is invisible to the reader otherwise.
   */
  emailBouncedAt?: Date | null;
  /** Resend's bounce type: `Permanent` or `Transient`. */
  emailBounceType?: string | null;
  emailComplainedAt?: Date | null;
  isPremium: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Maps a `User` (or any partial of it, e.g. an entity that has not been
 * rehydrated after `save()`) to the wire shape. Returns `null` for a
 * missing user so callers can decide between 404 and an empty payload.
 */
export const toPublicUser = (
  user: Partial<User> | null | undefined,
): PublicUser | null => {
  if (!user) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    surname: user.surname,
    email: user.email,
    authProvider: user.authProvider,
    hasPassword: !!user.password,
    role: user.role,
    imageUrl: user.imageUrl ?? null,
    emailBouncedAt: user.emailBouncedAt ?? null,
    emailBounceType: user.emailBounceType ?? null,
    emailComplainedAt: user.emailComplainedAt ?? null,
    isPremium: user.isPremium ?? true,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
};
