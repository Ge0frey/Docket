"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function QrCode({ url, caption }: { url: string; caption: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    // navy-950 on white, the design tokens' values (a canvas image can't read CSS variables)
    QRCode.toDataURL(url, { margin: 0, width: 360, errorCorrectionLevel: "M", color: { dark: "#0B1240", light: "#FFFFFF" } })
      .then((d) => live && setSrc(d))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [url]);
  return (
    <figure className="qr">
      <div className="qr__code">{src && <img src={src} alt={`QR code for ${url}`} />}</div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
