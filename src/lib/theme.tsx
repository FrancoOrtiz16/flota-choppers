import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

type Tema = "light" | "dark";

const ThemeContext = createContext<{ tema: Tema; alternar: () => void }>({
  tema: "light",
  alternar: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [tema, setTema] = useState<Tema>("light");

  useEffect(() => {
    // Siempre inicia en claro; solo se usa oscuro si el usuario lo eligió con el botón.
    let guardado: string | null = null;
    try {
      guardado = localStorage.getItem("choppi-tema");
    } catch {}
    const inicial: Tema = guardado === "dark" ? "dark" : "light";
    setTema(inicial);
    document.documentElement.classList.toggle("dark", inicial === "dark");
  }, []);

  const alternar = useCallback(() => {
    setTema((actual) => {
      const nuevo: Tema = actual === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("choppi-tema", nuevo);
      } catch {}
      document.documentElement.classList.toggle("dark", nuevo === "dark");
      return nuevo;
    });
  }, []);

  return <ThemeContext.Provider value={{ tema, alternar }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeToggle({ className }: { className?: string }) {
  const { tema, alternar } = useTheme();
  const oscuro = tema === "dark";
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={className}
      onClick={alternar}
      aria-label={oscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
      title={oscuro ? "Modo claro" : "Modo oscuro"}
    >
      {oscuro ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </Button>
  );
}
