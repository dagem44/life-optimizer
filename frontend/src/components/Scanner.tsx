import { useEffect, useRef, useState } from "react";
import { Dialog } from "./ui.tsx";

/** Reads a barcode with the camera. Everything is decoded on the device. */
export function Scanner({ onCode, onClose }: { onCode: (barcode: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState("");
  const report = useRef(onCode);
  report.current = onCode;

  useEffect(() => {
    let stopped = false;
    let stop = () => {};
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setProblem("The camera only works over HTTPS or on localhost. Type the barcode in instead.");
        return;
      }
      try {
        const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
        if (stopped) return;
        const controls = await new BrowserMultiFormatOneDReader().decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } } },
          video.current!,
          // Can run before the await below finishes, so it uses its own `scan` handle.
          (result, _error, scan) => {
            const code = result?.getText();
            // Grocery barcodes only: 8, 12, 13 or 14 digits.
            if (stopped || !code || !/^(\d{8}|\d{12,14})$/.test(code)) return;
            stopped = true;
            scan.stop();
            report.current(code);
          },
        );
        stop = () => controls.stop();
        if (stopped) stop();
      } catch (error) {
        if (stopped) return;
        const blocked = error instanceof DOMException && error.name === "NotAllowedError";
        setProblem(
          blocked
            ? "The camera is blocked. Allow it in your browser settings, or type the barcode in instead."
            : "No camera could be opened. Type the barcode in instead.",
        );
      }
    }
    void start();
    return () => {
      stopped = true;
      stop();
    };
  }, []);

  return (
    <Dialog title="Scan a barcode" onClose={onClose}>
      {problem ? (
        <p role="alert">{problem}</p>
      ) : (
        <>
          <div className="viewfinder"><video ref={video} muted playsInline /></div>
          <p className="muted">Hold the barcode flat inside the frame, about a hand's width away.</p>
        </>
      )}
      <button className="quiet wide" onClick={onClose}>{problem ? "Type it in" : "Cancel"}</button>
    </Dialog>
  );
}
