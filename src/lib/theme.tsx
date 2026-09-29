import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

type Tema = "light" | "dark";

const ThemeContext = createContext<{ tema: Tema; alternar: () => void }>({
  tema: "light",
  alternar: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [tema, setTema] = useState<Tema>("light");

  useEffect(() => {
    const guardado = localStorage.getItem("choppi-tema") as Tema | null;
    const prefiereOscuro = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const inicial: Tema = guardado ?? (prefiereOscuro ? "dark" : "light");
    setTema(inicial);
    document.documentElement.classList.toggle("dark", inicial === "dark");
  }, []);

  const alternar = useCallback(() => {
    setTema((actual) => {
      const nuevo: Tema = actual === "dark" ? "light" : "dark";
      localStorage.setItem("choppi-tema", nuevo);
      document.documentElement.classList.toggle("dark", nuevo === "dark");
      return nuevo;
    });
  }, []);

  return <ThemeContext.Provider value={{ tema, alternar }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
