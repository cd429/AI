"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Theme = "dark" | "light" | "system";

function apply(t: Theme) {
  const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    const saved = (localStorage.getItem("nx-theme") as Theme | null) ?? "light";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved preference after hydration
    setTheme(saved);
  }, []);
  const choose = (t: Theme) => {
    setTheme(t);
    localStorage.setItem("nx-theme", t);
    apply(t);
  };
  const options: { t: Theme; icon: typeof Sun; label: string }[] = [
    { t: "light", icon: Sun, label: "Light theme" },
    { t: "dark", icon: Moon, label: "Dark theme" },
    { t: "system", icon: Monitor, label: "System theme" },
  ];
  return (
    <div role="radiogroup" aria-label="Theme" className={cn("inline-flex rounded-md border border-border p-0.5", className)}>
      {options.map(({ t, icon: Icon, label }) => (
        <button
          key={t}
          role="radio"
          aria-checked={theme === t}
          aria-label={label}
          title={label}
          onClick={() => choose(t)}
          className={cn("rounded px-1.5 py-1 text-fg-3 hover:text-fg", theme === t && "bg-surface-2 text-fg")}
        >
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}
