"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

type IncompletePiPayment = {
  identifier?: string;
  transaction?: { txid?: string } | null;
  metadata?: Record<string, unknown>;
};

declare global {
  interface Window {
    Pi?: {
      init: (opts: { version: string; sandbox: boolean }) => void;
      authenticate: (
        scopes: string[],
        onIncompletePaymentFound: (payment: IncompletePiPayment) => void
      ) => Promise<{ accessToken: string; user: { uid: string; username: string } }>;
      createPayment: (
        paymentData: {
          amount: number;
          memo: string;
          metadata: Record<string, unknown>;
        },
        callbacks: {
          onReadyForServerApproval: (paymentId: string) => void;
          onReadyForServerCompletion: (paymentId: string, txid: string) => void;
          onCancel: (paymentId: string) => void;
          onError: (error: Error, payment?: unknown) => void;
        }
      ) => void;
    };
  }
}

export type PiUser = {
  id: number;
  pi_uid: string;
  username: string;
};

type PiContextValue = {
  sdkLoaded: boolean;
  user: PiUser | null;
  connecting: boolean;
  error: string | null;
  connectPi: () => Promise<PiUser | null>;
  disconnectPi: () => void;
  payForProPack: (
    siteId: number,
    onSuccess: () => void,
    onMessage: (msg: string) => void
  ) => Promise<void>;
};

const PiContext = createContext<PiContextValue>({
  sdkLoaded: false,
  user: null,
  connecting: false,
  error: null,
  connectPi: async () => null,
  disconnectPi: () => {},
  payForProPack: async () => {},
});

async function recoverIncompletePayment(payment: IncompletePiPayment) {
  const paymentId = payment?.identifier;
  const txid = payment?.transaction?.txid;
  if (!paymentId || !txid) return;
  try {
    await fetch("/api/py/payments/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payment_id: paymentId, txid }),
    });
  } catch {
    // Ignore background recovery failure; user can retry payment cleanly.
  }
}

export function PiProvider({ children }: { children: React.ReactNode }) {
  const [sdkLoaded, setSdkLoaded] = useState(false);
  const [user, setUser] = useState<PiUser | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("flowlens_pi_user");
      if (saved) setUser(JSON.parse(saved) as PiUser);
    } catch {
      // Ignore storage access failures.
    }

    const tryInit = () => {
      if (typeof window !== "undefined" && window.Pi) {
        try {
          const isSandboxHost =
            window.location.hostname.includes("sandbox.minepi.com") ||
            process.env.NEXT_PUBLIC_PI_SANDBOX !== "false";
          window.Pi.init({ version: "2.0", sandbox: isSandboxHost });
          setSdkLoaded(true);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    };

    if (!tryInit()) {
      const timer = setInterval(() => {
        if (tryInit()) clearInterval(timer);
      }, 400);
      return () => clearInterval(timer);
    }
  }, []);

  const connectPi = async (): Promise<PiUser | null> => {
    setError(null);
    if (typeof window === "undefined" || !window.Pi) {
      setError("Open inside Pi Browser or Pi Sandbox to sign in with Pi Authentication.");
      return null;
    }

    setConnecting(true);
    try {
      const inPiContext =
        window.self !== window.top ||
        /pibrowser/i.test(navigator.userAgent) ||
        window.location.hostname.includes("pinet.com") ||
        window.location.hostname.includes("minepi.com");
      const authPromise = window.Pi.authenticate(["username", "payments"], (incomplete) => {
        void recoverIncompletePayment(incomplete);
      });
      const auth = inPiContext
        ? await authPromise
        : await Promise.race([
            authPromise,
            new Promise<never>((_, reject) =>
              setTimeout(
                () =>
                  reject(
                    new Error(
                      "Pi Sign-In timed out — open this URL inside Pi Browser or Pi Developer Sandbox."
                    )
                  ),
                6000
              )
            ),
          ]);
      const res = await fetch("/api/py/auth/pi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ access_token: auth.accessToken }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json?.detail?.message || "Pi authentication verification failed.");
      }
      setUser(json.user as PiUser);
      try {
        sessionStorage.setItem("flowlens_pi_user", JSON.stringify(json.user));
      } catch {
        // Ignore storage restrictions.
      }
      return json.user as PiUser;
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Pi Authentication works inside Pi Browser or Pi Sandbox."
      );
      return null;
    } finally {
      setConnecting(false);
    }
  };

  const payForProPack = async (
    siteId: number,
    onSuccess: () => void,
    onMessage: (msg: string) => void
  ) => {
    const isMainnet = process.env.NEXT_PUBLIC_PI_SANDBOX === "false";
    const unit = isMainnet ? "Pi" : "Test-Pi";
    if (typeof window === "undefined" || !window.Pi) {
      onMessage(`Open inside Pi Browser or Pi Sandbox to pay 0.05 ${unit}.`);
      return;
    }

    let activeUser = user;
    if (!activeUser) {
      activeUser = await connectPi();
      if (!activeUser) {
        onMessage(`Sign in with Pi first to initiate ${isMainnet ? "Pi" : "Testnet Pi"} payment.`);
        return;
      }
    }

    window.Pi.createPayment(
      {
        amount: 0.05,
        memo: `FlowLens UrbanTwin Pro Pack #${siteId}`,
        metadata: { audit_id: siteId, user_id: activeUser.id },
      },
      {
        onReadyForServerApproval: async (paymentId: string) => {
          const res = await fetch("/api/py/payments/approve", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              payment_id: paymentId,
              audit_id: siteId,
              user_id: activeUser?.id ?? null,
              amount_pi: 0.05,
            }),
          });
          if (!res.ok) {
            const err = await res.json();
            onMessage(err?.detail?.message || "Server approval failed (verify PI_API_KEY).");
          }
        },
        onReadyForServerCompletion: async (paymentId: string, txid: string) => {
          const res = await fetch("/api/py/payments/complete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              payment_id: paymentId,
              txid,
              audit_id: siteId,
              user_id: activeUser?.id ?? null,
            }),
          });
          if (res.ok) {
            onSuccess();
            onMessage(`0.05 ${unit} payment settled on-chain — Pro Comparison & Watchdog Pack unlocked!`);
          } else {
            const err = await res.json();
            onMessage(err?.detail?.message || "Payment completion verification failed.");
          }
        },
        onCancel: () => onMessage("Pi payment cancelled."),
        onError: (err: Error) => onMessage(err.message || "Pi payment error."),
      }
    );
  };

  const disconnectPi = () => {
    setUser(null);
    setError(null);
    try {
      sessionStorage.removeItem("flowlens_pi_user");
    } catch {
      // Ignore storage access failures.
    }
  };

  return (
    <PiContext.Provider
      value={{ sdkLoaded, user, connecting, error, connectPi, disconnectPi, payForProPack }}
    >
      {children}
    </PiContext.Provider>
  );
}

export function usePi() {
  return useContext(PiContext);
}
