"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="bottom-right"
      gap={8}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-none !border !border-border !bg-popover !text-popover-foreground !shadow-float !font-sans !text-sm",
          description: "!text-muted-foreground",
          actionButton: "!rounded-none !bg-primary !text-primary-foreground",
          cancelButton: "!rounded-none !bg-muted !text-foreground",
          error: "!text-destructive",
        },
      }}
      {...props}
    />
  );
}
