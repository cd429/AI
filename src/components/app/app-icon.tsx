import { Box, Building2, Cloud, Code2, Globe, Rocket, Shield, ShoppingCart, Sparkles, Zap } from "lucide-react";

export const APP_ICONS = { box: Box, shield: Shield, globe: Globe, rocket: Rocket, cart: ShoppingCart, cloud: Cloud, code: Code2, zap: Zap, sparkles: Sparkles, building: Building2 } as const;

export function AppIcon({ icon }: { icon: string }) {
  const Icon = APP_ICONS[icon as keyof typeof APP_ICONS] ?? Box;
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-2 text-accent">
      <Icon className="size-4" aria-hidden />
    </span>
  );
}
