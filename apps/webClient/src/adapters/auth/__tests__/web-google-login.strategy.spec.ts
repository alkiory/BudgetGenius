import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Contract tests for `WebGoogleLoginStrategy`.
 *
 * Two properties matter after moving Firebase out of the entry:
 *
 * 1. Importing the strategy must NOT load `firebase/auth` or
 *    `@infrastructure/firebaseConfig`; both arrive on the first `login()`.
 *    The mock factories flip a flag when the real modules would have been
 *    evaluated, so a regression back to static imports fails before any
 *    assertion about the popup.
 * 2. On a Capacitor WebView the strategy is the redirect rung of the hybrid
 *    ladder: it calls `signInWithRedirect`, tags failures as
 *    `nativegoogle: signInWithRedirect failed: …`, and never falls through to
 *    the browser popup on that platform.
 */

const mocks = vi.hoisted(() => ({
  isNative: false,
  authLoaded: false,
  configLoaded: false,
  firebaseApp: { name: "test-app" },
  getFirebaseApp: vi.fn(),
  getAuth: vi.fn(() => ({ currentUser: null })),
  GoogleAuthProvider: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
}));

vi.mock("@infrastructure/platform", () => ({
  isNativePlatform: () => mocks.isNative,
}));

vi.mock("@infrastructure/firebaseConfig", () => {
  mocks.configLoaded = true;
  return { getFirebaseApp: mocks.getFirebaseApp };
});

vi.mock("firebase/auth", () => {
  mocks.authLoaded = true;
  return {
    getAuth: mocks.getAuth,
    GoogleAuthProvider: mocks.GoogleAuthProvider,
    signInWithPopup: mocks.signInWithPopup,
    signInWithRedirect: mocks.signInWithRedirect,
  };
});

// Imported after the mocks so the module graph resolves them, but the
// factories above only run when the strategy's dynamic imports execute.
import { WebGoogleLoginStrategy } from "../web-google-login.strategy";

const popupResult = {
  user: { getIdToken: vi.fn().mockResolvedValue("firebase-id-token") },
};

describe("WebGoogleLoginStrategy.login()", () => {
  beforeEach(() => {
    mocks.isNative = false;
    mocks.getFirebaseApp.mockReset().mockResolvedValue(mocks.firebaseApp);
    mocks.getAuth.mockClear();
    mocks.GoogleAuthProvider.mockClear();
    mocks.signInWithPopup.mockReset().mockResolvedValue(popupResult);
    mocks.signInWithRedirect.mockReset();
  });

  it("loads Firebase on the click, not with the module, and signs in with the popup", async () => {
    // The strategy module is already imported at this point. If Firebase had
    // been imported statically, both mock factories would have run and these
    // flags would be true.
    expect(mocks.authLoaded).toBe(false);
    expect(mocks.configLoaded).toBe(false);
    expect(mocks.getFirebaseApp).not.toHaveBeenCalled();

    const result = await new WebGoogleLoginStrategy().login();

    expect(mocks.authLoaded).toBe(true);
    expect(mocks.configLoaded).toBe(true);
    expect(mocks.getFirebaseApp).toHaveBeenCalledTimes(1);
    expect(mocks.getAuth).toHaveBeenCalledWith(mocks.firebaseApp);
    expect(mocks.GoogleAuthProvider).toHaveBeenCalledTimes(1);
    expect(mocks.signInWithPopup).toHaveBeenCalledTimes(1);
    expect(mocks.signInWithRedirect).not.toHaveBeenCalled();
    expect(result).toEqual({ idToken: "firebase-id-token" });
  });

  it("uses signInWithRedirect on a Capacitor WebView and tags its failures", async () => {
    mocks.isNative = true;
    mocks.signInWithRedirect.mockRejectedValueOnce(
      new Error("auth/operation-not-supported-in-this-environment"),
    );

    const strategy = new WebGoogleLoginStrategy();

    await expect(strategy.login()).rejects.toThrow(
      "nativegoogle: signInWithRedirect failed: auth/operation-not-supported-in-this-environment",
    );
    expect(mocks.signInWithRedirect).toHaveBeenCalledTimes(1);
    // The redirect rung must not silently degrade to a popup in a WebView.
    expect(mocks.signInWithPopup).not.toHaveBeenCalled();
  });

  it("stays pending after a redirect so the WebView can navigate away", async () => {
    mocks.isNative = true;
    mocks.signInWithRedirect.mockResolvedValueOnce(undefined);

    const outcome = await Promise.race([
      new WebGoogleLoginStrategy()
        .login()
        .then(() => "resolved")
        .catch(() => "rejected"),
      new Promise<string>((resolve) =>
        setTimeout(() => resolve("pending"), 20),
      ),
    ]);

    expect(outcome).toBe("pending");
    expect(mocks.signInWithPopup).not.toHaveBeenCalled();
  });

  it("fails before touching auth when Firebase is not configured", async () => {
    mocks.getFirebaseApp.mockResolvedValueOnce(null);

    await expect(new WebGoogleLoginStrategy().login()).rejects.toThrow(
      /Firebase is not configured/,
    );
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.signInWithPopup).not.toHaveBeenCalled();
    expect(mocks.signInWithRedirect).not.toHaveBeenCalled();
  });
});
