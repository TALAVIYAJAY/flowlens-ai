"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

declare global {
  interface Window {
    Pi?: {
      init: (opts: { version: string; sandbox: boolean }) => void;
      authenticate: (
        scopes: string[],
        onIncompletePaymentFound: (payment: unknown) => void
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
  payForProPack: (
    auditId: number,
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
  payForProPack: async () => {},
});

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
          const sandbox = process.env.NEXT_PUBLIC_PI_SANDBOX !== "false";
          window.Pi.init({ version: "2.0", sandbox });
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
      setError("Open inside Pi Browser to sign in with Pi Authentication.");
      return null;
    }

    setConnecting(true);
    try {
      const auth = await window.Pi.authenticate(["username", "payments"], () => {});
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
          : "Pi Authentication works inside the Pi Browser app."
      );
      return null;
    } finally {
      setConnecting(false);
    }
  };

  const payForProPack = async (
    auditId: number,
    onSuccess: () => void,
    onMessage: (msg: string) => void
  ) => {
    if (typeof window === "undefined" || !window.Pi) {
      onMessage("Open inside Pi Browser to run live 0.05 Testnet Pi payments.");
      return;
    }

    let activeUser = user;
    if (!activeUser) {
      activeUser = await connectPi();
      if (!activeUser) {
        onMessage("Sign in with Pi first to initiate Testnet Pi payment.");
        return;
      }
    }

    window.Pi.createPayment(
      {
        amount: 0.05,
        memo: `FlowLens AI Pro Blueprint #${auditId}`,
        metadata: { audit_id: auditId, user_id: activeUser.id },
      },
      {
        onReadyForServerApproval: async (paymentId: string) => {
          const res = await fetch("/api/py/payments/approve", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              payment_id: paymentId,
              audit_id: auditId,
              user_id: activeUser?.id ?? null,
              amount_pi: 0.05,
            }),
          });
          if (!res.ok) {
            const err = await res.json();
            onMessage(err?.detail?.message || "Server approval failed (check PI_API_KEY).");
          }
        },
        onReadyForServerCompletion: async (paymentId: string, txid: string) => {
          const res = await fetch("/api/py/payments/complete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              payment_id: paymentId,
              txid,
              audit_id: auditId,
              user_id: activeUser?.id ?? null,
            }),
          });
          if (res.ok) {
            onSuccess();
            onMessage("0.05 Testnet Pi payment completed — Pro Pack unlocked!");
          } else {
            const err = await res.json();
            onMessage(err?.detail?.message || "Payment completion check failed.");
          }
        },
        onCancel: () => onMessage("Pi payment cancelled."),
        onError: (err: Error) => onMessage(err.message || "Pi payment error."),
      }
    );
  };

  return (
    <PiContext.Provider
      value={{ sdkLoaded, user, connecting, error, connectPi, payForProPack }}
    >
      {children}
    </PiContext.Provider>
  );
}

export function usePi() {
  return useContext(PiContext);
}
