"use client";
import { useEffect, useRef, useState } from "react";
type Detector = {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
};
type DetectorConstructor = new (options: { formats: string[] }) => Detector;
/** Camera and integrated keyboard scanners are capabilities, never assumed hardware integrations. */
export default function TollScanner({
  onCode,
  onClose,
}: {
  onCode: (value: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let stopped = false,
      stream: MediaStream | undefined,
      timer: ReturnType<typeof setTimeout> | undefined;
    const Constructor = (
      globalThis as unknown as { BarcodeDetector?: DetectorConstructor }
    ).BarcodeDetector;
    if (!Constructor || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "Lecture caméra non disponible dans ce navigateur. Utilisez le scanner du terminal ou saisissez la référence.",
      );
      return;
    }
    let detector: Detector;
    try {
      detector = new Constructor({
        formats: ["qr_code", "code_128", "ean_13", "pdf417"],
      });
    } catch {
      setError(
        "Formats de scan non disponibles. Utilisez le scanner clavier ou la référence du ticket.",
      );
      return;
    }
    async function read() {
      if (stopped || !video.current) return;
      try {
        const codes = await detector.detect(video.current);
        if (codes[0]?.rawValue) {
          onCode(codes[0].rawValue);
          return;
        }
      } catch {
        /* No decodable frame. */
      }
      if (!stopped) timer = setTimeout(read, 250);
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then(async (s) => {
        stream = s;
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play();
          read();
        }
      })
      .catch(() => {
        stream?.getTracks().forEach((t) => t.stop());
        setError(
          "Caméra indisponible ou permission refusée. Vous pouvez utiliser la référence du ticket.",
        );
      });
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);
  return (
    <section className="card">
      <div className="row between">
        <h2>Scanner le ticket</h2>
        <button onClick={onClose}>Fermer la caméra</button>
      </div>
      {error ? (
        <p className="notice">{error}</p>
      ) : (
        <>
          <video
            ref={video}
            playsInline
            muted
            aria-label="Vue de la caméra pour lire un ticket"
          />
          <p className="muted">
            Cadrez le code. La lecture récupère une référence ; elle ne
            déclenche aucun encaissement.
          </p>
        </>
      )}
    </section>
  );
}
