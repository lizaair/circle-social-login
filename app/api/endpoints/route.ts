import { NextResponse } from "next/server";

const CIRCLE_BASE_URL = "https://api.circle.com";
const CIRCLE_API_KEY = process.env.CIRCLE_API_KEY as string;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, deviceId, userToken, walletId } = body || {};

    if (!CIRCLE_API_KEY) {
      return NextResponse.json(
        { error: "Missing API key" },
        { status: 500 }
      );
    }

    if (!action) {
      return NextResponse.json(
        { error: "Missing action" },
        { status: 400 }
      );
    }

    if (action === "createDeviceToken") {
      const res = await fetch(
        `${CIRCLE_BASE_URL}/v1/w3s/users/social/token`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${CIRCLE_API_KEY}`,
          },
          body: JSON.stringify({
            idempotencyKey: crypto.randomUUID(),
            deviceId,
          }),
        }
      );

      const json = await res.json();

      if (!res.ok) {
        return NextResponse.json(json, { status: res.status });
      }

      const data = json.data ?? json;

      return NextResponse.json({
        deviceToken: data.deviceToken,
        deviceEncryptionKey: data.deviceEncryptionKey,
      });
    }

    if (action === "initializeUser") {
      const res = await fetch(
        `${CIRCLE_BASE_URL}/v1/w3s/user/initialize`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${CIRCLE_API_KEY}`,
            "X-User-Token": userToken,
          },
          body: JSON.stringify({
            idempotencyKey: crypto.randomUUID(),
            accountType: "SCA",
            blockchains: ["ARC-TESTNET"],
          }),
        }
      );

      const json = await res.json();

      if (!res.ok) {
        return NextResponse.json(json, { status: res.status });
      }

      return NextResponse.json(json.data ?? json);
    }

    if (action === "listWallets") {
      const res = await fetch(`${CIRCLE_BASE_URL}/v1/w3s/wallets`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${CIRCLE_API_KEY}`,
          "X-User-Token": userToken,
        },
      });

      const json = await res.json();

      return NextResponse.json(json.data ?? json);
    }

    if (action === "getTokenBalance") {
      const res = await fetch(
        `${CIRCLE_BASE_URL}/v1/w3s/wallets/${walletId}/balances`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${CIRCLE_API_KEY}`,
            "X-User-Token": userToken,
          },
        }
      );

      const json = await res.json();

      return NextResponse.json(json.data ?? json);
    }

    return NextResponse.json(
      { error: "Unknown action" },
      { status: 400 }
    );
  } catch (e) {
    return NextResponse.json(
      { error: "Server error", details: String(e) },
      { status: 500 }
    );
  }
}
