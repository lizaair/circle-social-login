"use client";

import { useEffect } from "react";

export default function GoogleCallbackPage() {
  useEffect(() => {
    window.location.href = "/";
  }, []);

  return <div>Completing login...</div>;
}
