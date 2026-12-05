"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("floodguard-theme");
    const useDark = saved === "dark";
    setDark(useDark);
    document.documentElement.dataset.theme = useDark ? "dark" : "light";
  }, []);

  function toggle() {
    const nextDark = !dark;
    setDark(nextDark);
    document.documentElement.dataset.theme = nextDark ? "dark" : "light";
    window.localStorage.setItem("floodguard-theme", nextDark ? "dark" : "light");
  }

  return <button className="icon-button" aria-label={`Switch to ${dark ? "light" : "dark"} theme`} onClick={toggle}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>;
}
