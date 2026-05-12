"use client";

import { useEffect, useRef, useState } from "react";
import { setCookie, getCookie } from "cookies-next";
import { SocialLoginProvider } from "@circle-fin/w3s-pw-web-sdk/dist/src/types";
import type { W3SSdk } from "@circle-fin/w3s-pw-web-sdk";

const appId = process.env.NEXT_PUBLIC_CIRCLE_APP_ID as string;
const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID as string;

type LoginResult = {
  userToken: string;
  encryptionKey: string;
};

type Wallet = {
  id: string;
  address: string;
  blockchain: string;
  [key: string]: unknown;
};

export default function HomePage() {
  const sdkRef = useRef<W3SSdk | null>(null);

  const [sdkReady, setSdkReady] = useState(false);
  const [deviceId, setDeviceId] = useState<string>("");
  const [deviceIdLoading, setDeviceIdLoading] = useState(false);

  const [deviceToken, setDeviceToken] = useState<string>("");
  const [deviceEncryptionKey, setDeviceEncryptionKey] = useState<string>("");

  const [loginResult, setLoginResult] = useState<LoginResult | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [usdcBalance, setUsdcBalance] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("Initializing SDK...");

  // Initialize SDK
  useEffect(() => {
    let cancelled = false;

    const initSdk = async () => {
      try {
        const { W3SSdk } = await import("@circle-fin/w3s-pw-web-sdk");

        const onLoginComplete = (error: unknown, result: any) => {
          if (cancelled) return;
          if (error) {
            const err = error as any;
            setLoginError(err.message || "Login failed");
            setStatus("Login failed");
            return;
          }

          setLoginResult({ 
            userToken: result.userToken, 
            encryptionKey: result.encryptionKey 
          });
          setStatus("Login successful!");
        };

        const restoredAppId = (getCookie("appId") as string) || appId;
        const restoredGoogleClientId = (getCookie("google.clientId") as string) || googleClientId;
        const restoredDeviceToken = (getCookie("deviceToken") as string) || "";
        const restoredDeviceEncryptionKey = (getCookie("deviceEncryptionKey") as string) || "";

        const sdk = new W3SSdk({
          appSettings: { appId: restoredAppId },
          loginConfigs: {
            deviceToken: restoredDeviceToken,
            deviceEncryptionKey: restoredDeviceEncryptionKey,
            google: {
              clientId: restoredGoogleClientId,
              redirectUri: window.location.origin,
              selectAccountPrompt: true,
            },
          },
        }, onLoginComplete);

        sdkRef.current = sdk;
        setSdkReady(true);
      } catch (err) {
        console.error(err);
        setStatus("Failed to load SDK");
      }
    };

    initSdk();
    return () => { cancelled = true; };
  }, []);

  // Get deviceId
  useEffect(() => {
    if (!sdkReady || !sdkRef.current) return;

    const fetchDeviceId = async () => {
      try {
        const cached = localStorage.getItem("deviceId");
        if (cached) {
          setDeviceId(cached);
          return;
        }

        setDeviceIdLoading(true);
        const id = await sdkRef.current!.getDeviceId();
        setDeviceId(id);
        localStorage.setItem("deviceId", id);
      } catch (err) {
        console.error(err);
      } finally {
        setDeviceIdLoading(false);
      }
    };

    fetchDeviceId();
  }, [sdkReady]);

  const handleCreateDeviceToken = async () => {
    if (!deviceId) return setStatus("deviceId is not ready yet");

    try {
      setStatus("Creating device token...");
      const res = await fetch("/api/endpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "createDeviceToken", deviceId }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");

      setDeviceToken(data.deviceToken);
      setDeviceEncryptionKey(data.deviceEncryptionKey);

      setCookie("deviceToken", data.deviceToken);
      setCookie("deviceEncryptionKey", data.deviceEncryptionKey);

      setStatus("Device token created! Now click Login with Google");
    } catch (err: any) {
      setStatus("Device token creation failed");
    }
  };

  const handleLoginWithGoogle = () => {
    if (!sdkRef.current) return setStatus("SDK not ready");
    if (!deviceToken || !deviceEncryptionKey) return setStatus("Create device token first");

    setCookie("appId", appId);
    setCookie("google.clientId", googleClientId);
    setCookie("deviceToken", deviceToken);
    setCookie("deviceEncryptionKey", deviceEncryptionKey);

    sdkRef.current.updateConfigs({
      appSettings: { appId },
      loginConfigs: {
        deviceToken,
        deviceEncryptionKey,
        google: {
          clientId: googleClientId,
          redirectUri: window.location.origin,
          selectAccountPrompt: true,
        },
      },
    });

    setStatus("Redirecting to Google...");
    sdkRef.current.performLogin(SocialLoginProvider.GOOGLE);
  };

  const handleInitializeUser = async () => {
    if (!loginResult?.userToken) return setStatus("Please login first");

    try {
      setStatus("Initializing user...");
      const res = await fetch("/api/endpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          action: "initializeUser", 
          userToken: loginResult.userToken 
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.code === 155106) {
          setStatus("User already initialized. Loading wallet...");
          await loadWallets(loginResult.userToken);
          return;
        }
        throw new Error(data.error || data.message);
      }

      setChallengeId(data.challengeId);
      setStatus("User initialized. Click Create wallet");
    } catch (err: any) {
      setStatus("Initialize failed: " + err.message);
    }
  };

  const handleExecuteChallenge = () => {
    if (!sdkRef.current || !challengeId) return setStatus("No challengeId");

    sdkRef.current.setAuthentication({
      userToken: loginResult!.userToken,
      encryptionKey: loginResult!.encryptionKey,
    });

    setStatus("Executing challenge...");

    sdkRef.current.execute(challengeId, (error) => {
      if (error) {
        setStatus("Challenge failed: " + (error as any).message);
        return;
      }
      setStatus("Wallet created! Loading details...");
      setTimeout(() => loadWallets(loginResult!.userToken), 2000);
    });
  };

  const loadWallets = async (userToken: string) => {
    try {
      const res = await fetch("/api/endpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "listWallets", userToken }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error("Failed to load wallets");

      const walletList = data.wallets || [];
      setWallets(walletList);

      if (walletList.length > 0) {
        await loadUsdcBalance(userToken, walletList[0].id);
        setStatus("Wallet and USDC balance loaded successfully");
      }
    } catch (err) {
      setStatus("Failed to load wallets");
    }
  };

  const loadUsdcBalance = async (userToken: string, walletId: string) => {
    try {
      const res = await fetch("/api/endpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          action: "getTokenBalance", 
          userToken, 
          walletId 
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error("Failed to load balance");

      const balances = data.tokenBalances || [];
      const usdc = balances.find((t: any) => 
        t.token?.symbol?.includes("USDC") || t.token?.name?.includes("USDC")
      );

      setUsdcBalance(usdc?.amount || "0");
    } catch (err) {
      console.error(err);
      setUsdcBalance("Error loading balance");
    }
  };

  const primaryWallet = wallets[0];

  return (
    <main style={{ padding: "30px", fontFamily: "sans-serif", maxWidth: "800px", margin: "0 auto" }}>
      <h1>Create User Wallet with Google Login</h1>
      <p><strong>Status:</strong> {status}</p>

      <div style={{ margin: "25px 0", display: "flex", flexDirection: "column", gap: "12px" }}>
        <button onClick={handleCreateDeviceToken} disabled={!deviceId}>
          1. Create device token
        </button>

        <button onClick={handleLoginWithGoogle} disabled={!deviceToken || !deviceEncryptionKey}>
          2. Login with Google
        </button>

        <button onClick={handleInitializeUser} disabled={!loginResult}>
          3. Initialize user
        </button>

        <button onClick={handleExecuteChallenge} disabled={!challengeId}>
          4. Create wallet (execute challenge)
        </button>
      </div>

      {loginError && <p style={{ color: "red" }}>Error: {loginError}</p>}

      {primaryWallet && (
        <div style={{ marginTop: "20px", padding: "20px", background: "#f0f0f0", borderRadius: "8px" }}>
          <h3>Wallet Details</h3>
          <p><strong>Address:</strong> {primaryWallet.address}</p>
          <p><strong>Blockchain:</strong> {primaryWallet.blockchain}</p>
          {usdcBalance !== null && (
            <p><strong>USDC Balance:</strong> {usdcBalance}</p>
          )}
        </div>
      )}
    </main>
  );
}
