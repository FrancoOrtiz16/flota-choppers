export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          accion: string
          created_at: string
          id: string
          registro_id: string | null
          tabla: string
          user_email: string | null
          user_id: string | null
          valor_anterior: Json | null
          valor_nuevo: Json | null
        }
        Insert: {
          accion: string
          created_at?: string
          id?: string
          registro_id?: string | null
          tabla: string
          user_email?: string | null
          user_id?: string | null
          valor_anterior?: Json | null
          valor_nuevo?: Json | null
        }
        Update: {
          accion?: string
          created_at?: string
          id?: string
          registro_id?: string | null
          tabla?: string
          user_email?: string | null
          user_id?: string | null
          valor_anterior?: Json | null
          valor_nuevo?: Json | null
        }
        Relationships: []
      }
      choppers: {
        Row: {
          cedula: string
          codigo: string
          comentarios: string
          correo: string | null
          created_at: string
          created_by: string | null
          dom: string | null
          estado: string
          firmo_contrato: boolean
          flota: string
          id: string
          id_sistema: string | null
          jue: string | null
          lun: string | null
          mar: string | null
          mie: string | null
          nombre: string
          sab: string | null
          tiene_camisa: boolean
          tipo: string
          updated_at: string
          vehiculo: string
          vie: string | null
          whatsapp: string
        }
        Insert: {
          cedula: string
          codigo: string
          comentarios?: string
          correo?: string | null
          created_at?: string
          created_by?: string | null
          dom?: string | null
          estado?: string
          firmo_contrato?: boolean
          flota: string
          id?: string
          id_sistema?: string | null
          jue?: string | null
          lun?: string | null
          mar?: string | null
          mie?: string | null
          nombre: string
          sab?: string | null
          tiene_camisa?: boolean
          tipo: string
          updated_at?: string
          vehiculo: string
          vie?: string | null
          whatsapp: string
        }
        Update: {
          cedula?: string
          codigo?: string
          comentarios?: string
          correo?: string | null
          created_at?: string
          created_by?: string | null
          dom?: string | null
          estado?: string
          firmo_contrato?: boolean
          flota?: string
          id?: string
          id_sistema?: string | null
          jue?: string | null
          lun?: string | null
          mar?: string | null
          mie?: string | null
          nombre?: string
          sab?: string | null
          tiene_camisa?: boolean
          tipo?: string
          updated_at?: string
          vehiculo?: string
          vie?: string | null
          whatsapp?: string
        }
        Relationships: [
          {
            foreignKeyName: "choppers_dom_fkey"
            columns: ["dom"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_jue_fkey"
            columns: ["jue"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_lun_fkey"
            columns: ["lun"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_mar_fkey"
            columns: ["mar"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_mie_fkey"
            columns: ["mie"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_sab_fkey"
            columns: ["sab"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_vie_fkey"
            columns: ["vie"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
        ]
      }
      profiles: {
        Row: {
          activo: boolean
          created_at: string
          email: string
          id: string
          nombre: string
          ultimo_acceso: string | null
          updated_at: string
        }
        Insert: {
          activo?: boolean
          created_at?: string
          email?: string
          id: string
          nombre?: string
          ultimo_acceso?: string | null
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          email?: string
          id?: string
          nombre?: string
          ultimo_acceso?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      turnos: {
        Row: {
          aplica_a: string
          break_fin: string | null
          break_inicio: string | null
          codigo: string
          color: string
          created_at: string
          cuenta_cobertura: boolean
          descripcion: string
          hora_fin: string | null
          hora_inicio: string | null
          horas_efectivas: number | null
          id: string
          nombre: string
          updated_at: string
        }
        Insert: {
          aplica_a?: string
          break_fin?: string | null
          break_inicio?: string | null
          codigo: string
          color?: string
          created_at?: string
          cuenta_cobertura?: boolean
          descripcion?: string
          hora_fin?: string | null
          hora_inicio?: string | null
          horas_efectivas?: number | null
          id?: string
          nombre: string
          updated_at?: string
        }
        Update: {
          aplica_a?: string
          break_fin?: string | null
          break_inicio?: string | null
          codigo?: string
          color?: string
          created_at?: string
          cuenta_cobertura?: boolean
          descripcion?: string
          hora_fin?: string | null
          hora_inicio?: string | null
          horas_efectivas?: number | null
          id?: string
          nombre?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      choppers_resumen: {
        Row: {
          alerta_por_confirmar: boolean | null
          alerta_sin_horario: boolean | null
          cedula: string | null
          codigo: string | null
          comentarios: string | null
          correo: string | null
          created_at: string | null
          created_by: string | null
          dias_semana: number | null
          dom: string | null
          estado: string | null
          firmo_contrato: boolean | null
          flota: string | null
          horas_semana: number | null
          id: string | null
          id_sistema: string | null
          jue: string | null
          lun: string | null
          mar: string | null
          mie: string | null
          nombre: string | null
          sab: string | null
          tiene_camisa: boolean | null
          tipo: string | null
          updated_at: string | null
          vehiculo: string | null
          vie: string | null
          whatsapp: string | null
        }
        Insert: {
          alerta_por_confirmar?: never
          alerta_sin_horario?: never
          cedula?: string | null
          codigo?: string | null
          comentarios?: string | null
          correo?: string | null
          created_at?: string | null
          created_by?: string | null
          dias_semana?: never
          dom?: string | null
          estado?: string | null
          firmo_contrato?: boolean | null
          flota?: string | null
          horas_semana?: never
          id?: string | null
          id_sistema?: string | null
          jue?: string | null
          lun?: string | null
          mar?: string | null
          mie?: string | null
          nombre?: string | null
          sab?: string | null
          tiene_camisa?: boolean | null
          tipo?: string | null
          updated_at?: string | null
          vehiculo?: string | null
          vie?: string | null
          whatsapp?: string | null
        }
        Update: {
          alerta_por_confirmar?: never
          alerta_sin_horario?: never
          cedula?: string | null
          codigo?: string | null
          comentarios?: string | null
          correo?: string | null
          created_at?: string | null
          created_by?: string | null
          dias_semana?: never
          dom?: string | null
          estado?: string | null
          firmo_contrato?: boolean | null
          flota?: string | null
          horas_semana?: never
          id?: string | null
          id_sistema?: string | null
          jue?: string | null
          lun?: string | null
          mar?: string | null
          mie?: string | null
          nombre?: string | null
          sab?: string | null
          tiene_camisa?: boolean | null
          tipo?: string | null
          updated_at?: string | null
          vehiculo?: string | null
          vie?: string | null
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "choppers_dom_fkey"
            columns: ["dom"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_jue_fkey"
            columns: ["jue"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_lun_fkey"
            columns: ["lun"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_mar_fkey"
            columns: ["mar"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_mie_fkey"
            columns: ["mie"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_sab_fkey"
            columns: ["sab"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "choppers_vie_fkey"
            columns: ["vie"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
        ]
      }
    }
    Functions: {
      ensure_profile: { Args: { _nombre?: string }; Returns: undefined }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      turno_uso: { Args: { _codigo: string }; Returns: number }
    }
    Enums: {
      app_role: "admin" | "soporte"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "soporte"],
    },
  },
} as const
