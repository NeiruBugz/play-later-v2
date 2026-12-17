import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

import { ThemeContext, type Theme } from "@/shared/lib/theme";
import { TooltipProvider } from "@/shared/ui/tooltip";

function subscribeToHtmlClass(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}

const isDarkClassSet = () =>
  document.documentElement.classList.contains("dark");

function setHtmlTheme(theme: Theme) {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle(
    "dark",
    theme === "dark" || (theme === "system" && prefersDark)
  );
}

export function DesignSystemProvider({ children }: { children?: ReactNode }) {
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory(),
    })
  );
  const isDark = useSyncExternalStore(
    subscribeToHtmlClass,
    isDarkClassSet,
    () => false
  );
  const themeValue = useMemo(() => {
    const resolvedTheme = isDark ? ("dark" as const) : ("light" as const);
    return { theme: resolvedTheme, resolvedTheme, setTheme: setHtmlTheme };
  }, [isDark]);

  return (
    <ThemeContext.Provider value={themeValue}>
      <RouterContextProvider router={router}>
        <TooltipProvider>{children}</TooltipProvider>
      </RouterContextProvider>
    </ThemeContext.Provider>
  );
}
