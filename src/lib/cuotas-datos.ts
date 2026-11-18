import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useCuotasDeuda(debtId: string | null | undefined) {
  return useQuery({
    queryKey: ["debts", "cuotas", debtId],
    enabled: !!debtId,
    queryFn: async () => {
      const { data, error } = await supabase.from("debt_cuotas_estado").select("*").eq("debt_id", debtId!).order("numero");
      if (error) throw error;
      return data;
    },
  });
}

// Agenda de cobro: cuotas vencidas o que vencen hasta «hasta» (incluida), de deudas con saldo.
export function useAgendaCobro(hasta: string) {
  return useQuery({
    queryKey: ["debts", "agenda", hasta],
    queryFn: async () => {
      const { data, error } = await supabase.from("debt_cuotas_estado").select("*")
        .in("estado", ["Vencida", "Vence hoy", "Por cobrar"]).lte("fecha", hasta).order("fecha").order("numero").limit(1000);
      if (error) throw error;
      return data;
    },
  });
}
