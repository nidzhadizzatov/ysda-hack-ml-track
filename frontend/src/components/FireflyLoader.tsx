import type { CSSProperties } from "react";

export function FireflyLoader() {
  return (
    <div
      className="firefly-loader"
      role="status"
      aria-label="Собираем твою колоду"
    >
      <span className="firefly-haze" aria-hidden="true" />
      <span className="firefly-swarm" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <i
            key={i}
            style={
              {
                "--x": `${Math.cos(i * 2.4) * (30 + (i % 5) * 13)}px`,
                "--y": `${Math.sin(i * 2.4) * (22 + (i % 5) * 10)}px`,
                "--delay": `${-i * 0.27}s`,
                "--duration": `${2.8 + (i % 4) * 0.45}s`,
              } as CSSProperties
            }
          />
        ))}
      </span>
    </div>
  );
}
