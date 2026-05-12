import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { code } = await req.json();

  const client_id = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID!;
  const client_secret = process.env.GOOGLE_CLIENT_SECRET!;

  const redirect_uri = "http://localhost:3000";

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      code,
      client_id,
      client_secret,
      redirect_uri,
      grant_type: "authorization_code",
    }),
  });

  const data = await res.json();

  return NextResponse.json(data);
}
