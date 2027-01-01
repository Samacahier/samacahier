"use client";

import { useEffect } from "react";

export default function EnregistrerSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
