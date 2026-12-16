// Adapted from React Bits "Aurora" background — subtly animated gradient blobs.
// Used as a backdrop behind content pages to lift the visual depth.
import { useEffect, useRef } from "react";

interface Props {
  /** Array of hex colors for the aurora bands. */
  colors?: string[];
  opacity?: number;
  speed?: number;
  className?: string;
}

export function Aurora({
  colors = ["#1fb5a5", "#ff5d73", "#ffb347", "#5ff0d0"],
  opacity = 0.22,
  speed = 1,
  className = "",
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;
    let t = 0;

    const resize = () => {
      canvas.width = canvas.offsetWidth * devicePixelRatio;
      canvas.height = canvas.offsetHeight * devicePixelRatio;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const blobs = colors.map((color, i) => ({
      color,
      x: (0.2 + i * 0.22) % 1,
      y: (0.1 + i * 0.3) % 1,
      rx: 0.55 + i * 0.08,
      ry: 0.38 + i * 0.06,
      speedX: (0.0003 + i * 0.00011) * speed,
      speedY: (0.00019 + i * 0.00009) * speed,
      phase: i * 1.4,
    }));

    function draw() {
      t += 0.016;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const w = canvas.width;
      const h = canvas.height;
      for (const b of blobs) {
        const cx = (b.x + Math.sin(t * b.speedX * 60 + b.phase) * 0.18) * w;
        const cy = (b.y + Math.cos(t * b.speedY * 60 + b.phase * 0.7) * 0.14) * h;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, b.rx * w);
        grad.addColorStop(0, b.color + Math.round(opacity * 255).toString(16).padStart(2, "0"));
        grad.addColorStop(1, b.color + "00");
        ctx.beginPath();
        ctx.ellipse(cx, cy, b.rx * w, b.ry * h, 0, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [colors, opacity, speed]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={`aurora ${className}`}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
    />
  );
}
