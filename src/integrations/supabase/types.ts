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
      ajustes_operacion: {
        Row: {
          avisos_faltantes_slack: boolean
          capacidad_pedidos_hora: number
          faltante_dias: number
          faltante_umbral: number
          fill_rate_minimo: number
          id: boolean
          justificar_desde: string
          palabras_alerta: string[]
          pausa_nivel2_mes: number
          reconocimiento_min_fuera_turno: number
          suspensiones_terminacion: number
          tope_cargos_fijo_usd: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avisos_faltantes_slack?: boolean
          capacidad_pedidos_hora?: number
          faltante_dias?: number
          faltante_umbral?: number
          fill_rate_minimo?: number
          id?: boolean
          justificar_desde?: string
          palabras_alerta?: string[]
          pausa_nivel2_mes?: number
          reconocimiento_min_fuera_turno?: number
          suspensiones_terminacion?: number
          tope_cargos_fijo_usd?: number
          updated_at?: string
        }
        Update: {
          avisos_faltantes_slack?: boolean
          capacidad_pedidos_hora?: number
          faltante_dias?: number
          faltante_umbral?: number
          fill_rate_minimo?: number
          id?: boolean
          justificar_desde?: string
          palabras_alerta?: string[]
          pausa_nivel2_mes?: number
          reconocimiento_min_fuera_turno?: number
          suspensiones_terminacion?: number
          tope_cargos_fijo_usd?: number
          updated_at?: string
        }
        Relationships: []
      }
      ajustes_puntualidad: {
        Row: {
          a_tiempo_max_min: number
          id: boolean
          tarde_leve_max_min: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          a_tiempo_max_min?: number
          id?: boolean
          tarde_leve_max_min?: number
          updated_at?: string
        }
        Update: {
          a_tiempo_max_min?: number
          id?: boolean
          tarde_leve_max_min?: number
          updated_at?: string
        }
        Relationships: []
      }
      aprobados_ya_registrados: {
        Row: {
          candidato_id: string
          created_at: string
          marcado_por: string | null
        }
        ComputedFields: never
        Insert: {
          candidato_id: string
          created_at?: string
          marcado_por?: string | null
        }
        Update: {
          candidato_id?: string
          created_at?: string
          marcado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "aprobados_ya_registrados_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: true
            referencedRelation: "candidatos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aprobados_ya_registrados_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: true
            referencedRelation: "candidatos_lista"
            referencedColumns: ["id"]
          },
        ]
      }
      asistencias: {
        Row: {
          chopper_id: string
          compensa_falta_id: string | null
          created_at: string
          fecha: string
          id: string
          nota: string
          registrado_por: string | null
          tipo: string
          turno: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chopper_id: string
          compensa_falta_id?: string | null
          created_at?: string
          fecha: string
          id?: string
          nota?: string
          registrado_por?: string | null
          tipo: string
          turno?: string | null
          updated_at?: string
        }
        Update: {
          chopper_id?: string
          compensa_falta_id?: string | null
          created_at?: string
          fecha?: string
          id?: string
          nota?: string
          registrado_por?: string | null
          tipo?: string
          turno?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "asistencias_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asistencias_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asistencias_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "asistencias_compensa_falta_id_fkey"
            columns: ["compensa_falta_id"]
            isOneToOne: true
            referencedRelation: "asistencias"
            referencedColumns: ["id"]
          },
        ]
      }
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
        ComputedFields: never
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
      aviso_salida_config: {
        Row: {
          activo: boolean
          id: number
          mensaje: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          id?: number
          mensaje?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          id?: number
          mensaje?: string
          updated_at?: string
        }
        Relationships: []
      }
      aviso_salida_horarios: {
        Row: {
          dia: number
          hora: string | null
          ultimo_envio: string | null
        }
        ComputedFields: never
        Insert: {
          dia: number
          hora?: string | null
          ultimo_envio?: string | null
        }
        Update: {
          dia?: number
          hora?: string | null
          ultimo_envio?: string | null
        }
        Relationships: []
      }
      avisos_faltantes: {
        Row: {
          cantidad: number
          codigo_pedido: string
          creado_por: string | null
          created_at: string
          enviado_at: string | null
          error: string | null
          estado: string
          id: string
          intentos: number
          mensaje: string
          pedido_id: string
          productos: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cantidad: number
          codigo_pedido: string
          creado_por?: string | null
          created_at?: string
          enviado_at?: string | null
          error?: string | null
          estado?: string
          id?: string
          intentos?: number
          mensaje: string
          pedido_id: string
          productos?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          cantidad?: number
          codigo_pedido?: string
          creado_por?: string | null
          created_at?: string
          enviado_at?: string | null
          error?: string | null
          estado?: string
          id?: string
          intentos?: number
          mensaje?: string
          pedido_id?: string
          productos?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "avisos_faltantes_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "comentarios_temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_faltantes_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_faltantes_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders_tiempos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_faltantes_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_calidad_datos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_faltantes_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_cancelados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_faltantes_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_faltantes_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_reales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_faltantes_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["pedido_id"]
          },
        ]
      }
      bot_casos: {
        Row: {
          activo: boolean
          alerta: string | null
          anexo_b: string | null
          aplica_a: string | null
          ejemplos: string[]
          escalera_fijo: string[]
          escalera_regular: string[]
          guion: string | null
          id: string
          nivel: number | null
          orden: number | null
          pedido: string | null
          porque: string | null
          registro: string | null
          seccion: string | null
          si_reporto: string | null
          tipo_flota: string | null
          titulo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          alerta?: string | null
          anexo_b?: string | null
          aplica_a?: string | null
          ejemplos?: string[]
          escalera_fijo?: string[]
          escalera_regular?: string[]
          guion?: string | null
          id: string
          nivel?: number | null
          orden?: number | null
          pedido?: string | null
          porque?: string | null
          registro?: string | null
          seccion?: string | null
          si_reporto?: string | null
          tipo_flota?: string | null
          titulo?: string | null
          updated_at?: string
        }
        Update: {
          activo?: boolean
          alerta?: string | null
          anexo_b?: string | null
          aplica_a?: string | null
          ejemplos?: string[]
          escalera_fijo?: string[]
          escalera_regular?: string[]
          guion?: string | null
          id?: string
          nivel?: number | null
          orden?: number | null
          pedido?: string | null
          porque?: string | null
          registro?: string | null
          seccion?: string | null
          si_reporto?: string | null
          tipo_flota?: string | null
          titulo?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      bot_consultas: {
        Row: {
          canal: string | null
          caso_id: string | null
          confianza: string | null
          consulta_id: string | null
          created_at: string
          id: string
          mensaje: string | null
          score: number | null
          tipo: string | null
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          canal?: string | null
          caso_id?: string | null
          confianza?: string | null
          consulta_id?: string | null
          created_at?: string
          id?: string
          mensaje?: string | null
          score?: number | null
          tipo?: string | null
          usuario?: string | null
        }
        Update: {
          canal?: string | null
          caso_id?: string | null
          confianza?: string | null
          consulta_id?: string | null
          created_at?: string
          id?: string
          mensaje?: string | null
          score?: number | null
          tipo?: string | null
          usuario?: string | null
        }
        Relationships: []
      }
      bot_pruebas: {
        Row: {
          caso_esperado: string | null
          frase: string
          id: string
        }
        ComputedFields: never
        Insert: {
          caso_esperado?: string | null
          frase: string
          id?: string
        }
        Update: {
          caso_esperado?: string | null
          frase?: string
          id?: string
        }
        Relationships: []
      }
      candidato_documentos: {
        Row: {
          archivo: string
          bytes: number
          candidato_id: string
          created_at: string
          id: string
          nombre: string
          origen: string
          ruta: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          archivo?: string
          bytes: number
          candidato_id: string
          created_at?: string
          id?: string
          nombre: string
          origen?: string
          ruta: string
          tipo: string
        }
        Update: {
          archivo?: string
          bytes?: number
          candidato_id?: string
          created_at?: string
          id?: string
          nombre?: string
          origen?: string
          ruta?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidato_documentos_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "candidatos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidato_documentos_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "candidatos_lista"
            referencedColumns: ["id"]
          },
        ]
      }
      candidato_etapas: {
        Row: {
          cambiado_por: string | null
          candidato_id: string
          etapa_anterior: string | null
          etapa_nueva: string
          fecha: string
          id: string
          origen: string
        }
        ComputedFields: never
        Insert: {
          cambiado_por?: string | null
          candidato_id: string
          etapa_anterior?: string | null
          etapa_nueva: string
          fecha?: string
          id?: string
          origen: string
        }
        Update: {
          cambiado_por?: string | null
          candidato_id?: string
          etapa_anterior?: string | null
          etapa_nueva?: string
          fecha?: string
          id?: string
          origen?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidato_etapas_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "candidatos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidato_etapas_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "candidatos_lista"
            referencedColumns: ["id"]
          },
        ]
      }
      candidatos: {
        Row: {
          cedula: string
          clave: string
          correo: string
          created_at: string
          datos_extra: NonNullable<Json>
          direccion: string
          documentos: NonNullable<Json>
          en_excel: boolean
          etapa: string
          etapa_excel: string | null
          evento_capacitacion: string | null
          evento_entrevista: string | null
          experiencia: boolean | null
          experiencia_detalle: string
          fecha_capacitacion: string | null
          fecha_entrevista: string | null
          fecha_nacimiento: string | null
          fecha_registro: string
          fila_excel: number | null
          hash_excel: string | null
          id: string
          nombre: string
          notas: string
          origen: string
          telefono: string
          token_entrega: string
          updated_at: string
          vehiculo: string
          vehiculo_marca: string
          vehiculo_modelo: string
          zona: string
          zona_asignada: string
        }
        ComputedFields: never
        Insert: {
          cedula?: string
          clave: string
          correo?: string
          created_at?: string
          datos_extra?: NonNullable<Json>
          direccion?: string
          documentos?: NonNullable<Json>
          en_excel?: boolean
          etapa: string
          etapa_excel?: string | null
          evento_capacitacion?: string | null
          evento_entrevista?: string | null
          experiencia?: boolean | null
          experiencia_detalle?: string
          fecha_capacitacion?: string | null
          fecha_entrevista?: string | null
          fecha_nacimiento?: string | null
          fecha_registro?: string
          fila_excel?: number | null
          hash_excel?: string | null
          id?: string
          nombre: string
          notas?: string
          origen?: string
          telefono?: string
          token_entrega?: string
          updated_at?: string
          vehiculo?: string
          vehiculo_marca?: string
          vehiculo_modelo?: string
          zona?: string
          zona_asignada?: string
        }
        Update: {
          cedula?: string
          clave?: string
          correo?: string
          created_at?: string
          datos_extra?: NonNullable<Json>
          direccion?: string
          documentos?: NonNullable<Json>
          en_excel?: boolean
          etapa?: string
          etapa_excel?: string | null
          evento_capacitacion?: string | null
          evento_entrevista?: string | null
          experiencia?: boolean | null
          experiencia_detalle?: string
          fecha_capacitacion?: string | null
          fecha_entrevista?: string | null
          fecha_nacimiento?: string | null
          fecha_registro?: string
          fila_excel?: number | null
          hash_excel?: string | null
          id?: string
          nombre?: string
          notas?: string
          origen?: string
          telefono?: string
          token_entrega?: string
          updated_at?: string
          vehiculo?: string
          vehiculo_marca?: string
          vehiculo_modelo?: string
          zona?: string
          zona_asignada?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidatos_etapa_excel_fk"
            columns: ["etapa_excel"]
            isOneToOne: false
            referencedRelation: "reclutamiento_etapas"
            referencedColumns: ["nombre"]
          },
          {
            foreignKeyName: "candidatos_etapa_fk"
            columns: ["etapa"]
            isOneToOne: false
            referencedRelation: "reclutamiento_etapas"
            referencedColumns: ["nombre"]
          },
        ]
      }
      casos_calificacion: {
        Row: {
          cerrado_at: string | null
          created_at: string
          estado: string
          id: string
          motivo: string
          nota_cierre: string
          pedido_id: string
          responsable: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cerrado_at?: string | null
          created_at?: string
          estado?: string
          id?: string
          motivo: string
          nota_cierre?: string
          pedido_id: string
          responsable?: string | null
          updated_at?: string
        }
        Update: {
          cerrado_at?: string | null
          created_at?: string
          estado?: string
          id?: string
          motivo?: string
          nota_cierre?: string
          pedido_id?: string
          responsable?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "comentarios_temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "orders_tiempos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "pedidos_calidad_datos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "pedidos_cancelados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "pedidos_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "pedidos_reales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["pedido_id"]
          },
        ]
      }
      chopper_documentos: {
        Row: {
          candidato_id: string | null
          chopper_id: string | null
          created_at: string
          destinatario: string
          generado_por: string | null
          id: string
          modelo_id: string | null
          nombre: string
          pdf_path: string
          valores: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          candidato_id?: string | null
          chopper_id?: string | null
          created_at?: string
          destinatario?: string
          generado_por?: string | null
          id?: string
          modelo_id?: string | null
          nombre: string
          pdf_path: string
          valores?: NonNullable<Json>
        }
        Update: {
          candidato_id?: string | null
          chopper_id?: string | null
          created_at?: string
          destinatario?: string
          generado_por?: string | null
          id?: string
          modelo_id?: string | null
          nombre?: string
          pdf_path?: string
          valores?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "chopper_documentos_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "candidatos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chopper_documentos_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "candidatos_lista"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chopper_documentos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chopper_documentos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chopper_documentos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "chopper_documentos_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "documento_modelos"
            referencedColumns: ["id"]
          },
        ]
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
          meta_score: number | null
          mie: string | null
          nombre: string
          rotativo_cada: number | null
          rotativo_desde: string | null
          rotativo_turno: string | null
          sab: string | null
          tiene_camisa: boolean
          tipo: string
          token_tiempos: string
          updated_at: string
          vehiculo: string
          vie: string | null
          whatsapp: string
        }
        ComputedFields: never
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
          meta_score?: number | null
          mie?: string | null
          nombre: string
          rotativo_cada?: number | null
          rotativo_desde?: string | null
          rotativo_turno?: string | null
          sab?: string | null
          tiene_camisa?: boolean
          tipo: string
          token_tiempos?: string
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
          meta_score?: number | null
          mie?: string | null
          nombre?: string
          rotativo_cada?: number | null
          rotativo_desde?: string | null
          rotativo_turno?: string | null
          sab?: string | null
          tiene_camisa?: boolean
          tipo?: string
          token_tiempos?: string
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
            foreignKeyName: "choppers_rotativo_turno_fkey"
            columns: ["rotativo_turno"]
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
      clientes_investigacion: {
        Row: {
          contactado_at: string | null
          contactos: number
          created_at: string
          datos: NonNullable<Json>
          email: string | null
          id: string
          id_externo: string | null
          nombre: string
          origen: string
          pedidos: number | null
          registrado_at: string | null
          telefono: string | null
          token_encuesta: string
          ultima_compra_at: string | null
          updated_at: string
          zona: string | null
        }
        ComputedFields: never
        Insert: {
          contactado_at?: string | null
          contactos?: number
          created_at?: string
          datos?: NonNullable<Json>
          email?: string | null
          id?: string
          id_externo?: string | null
          nombre?: string
          origen?: string
          pedidos?: number | null
          registrado_at?: string | null
          telefono?: string | null
          token_encuesta?: string
          ultima_compra_at?: string | null
          updated_at?: string
          zona?: string | null
        }
        Update: {
          contactado_at?: string | null
          contactos?: number
          created_at?: string
          datos?: NonNullable<Json>
          email?: string | null
          id?: string
          id_externo?: string | null
          nombre?: string
          origen?: string
          pedidos?: number | null
          registrado_at?: string | null
          telefono?: string | null
          token_encuesta?: string
          ultima_compra_at?: string | null
          updated_at?: string
          zona?: string | null
        }
        Relationships: []
      }
      clientes_respuestas: {
        Row: {
          cliente_id: string
          comentario: string
          created_at: string
          faltantes: string[]
          id: string
          intencion: number
          motivo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          comentario?: string
          created_at?: string
          faltantes: string[]
          id?: string
          intencion: number
          motivo: string
          updated_at?: string
        }
        Update: {
          cliente_id?: string
          comentario?: string
          created_at?: string
          faltantes?: string[]
          id?: string
          intencion?: number
          motivo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clientes_respuestas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: true
            referencedRelation: "clientes_investigacion"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clientes_respuestas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: true
            referencedRelation: "clientes_investigacion_estado"
            referencedColumns: ["id"]
          },
        ]
      }
      comercios: {
        Row: {
          contacto: string
          created_at: string
          direccion: string
          horario: string
          id: string
          id_sistema: string | null
          latitud: number | null
          longitud: number | null
          marca: string
          nombre: string
          notas: string
          pedidos_totales: number | null
          ultimo_pedido: string | null
          updated_at: string
          zona: string | null
        }
        ComputedFields: never
        Insert: {
          contacto?: string
          created_at?: string
          direccion?: string
          horario?: string
          id?: string
          id_sistema?: string | null
          latitud?: number | null
          longitud?: number | null
          marca?: string
          nombre: string
          notas?: string
          pedidos_totales?: number | null
          ultimo_pedido?: string | null
          updated_at?: string
          zona?: string | null
        }
        Update: {
          contacto?: string
          created_at?: string
          direccion?: string
          horario?: string
          id?: string
          id_sistema?: string | null
          latitud?: number | null
          longitud?: number | null
          marca?: string
          nombre?: string
          notas?: string
          pedidos_totales?: number | null
          ultimo_pedido?: string | null
          updated_at?: string
          zona?: string | null
        }
        Relationships: []
      }
      consecuencias_incidencia: {
        Row: {
          alerta: string
          cargo_usd: number
          consecuencia: string
          contador: string | null
          created_at: string
          debito_mercancia: boolean
          descuento_pct: number
          id: string
          ocurrencia: number
          regimen: string
          suspension: boolean
          tipo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alerta?: string
          cargo_usd?: number
          consecuencia: string
          contador?: string | null
          created_at?: string
          debito_mercancia?: boolean
          descuento_pct?: number
          id?: string
          ocurrencia: number
          regimen: string
          suspension?: boolean
          tipo?: string | null
          updated_at?: string
        }
        Update: {
          alerta?: string
          cargo_usd?: number
          consecuencia?: string
          contador?: string | null
          created_at?: string
          debito_mercancia?: boolean
          descuento_pct?: number
          id?: string
          ocurrencia?: number
          regimen?: string
          suspension?: boolean
          tipo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "consecuencias_incidencia_tipo_fkey"
            columns: ["tipo"]
            isOneToOne: false
            referencedRelation: "tipos_incidencia"
            referencedColumns: ["nombre"]
          },
        ]
      }
      correo_envios: {
        Row: {
          adjuntos: NonNullable<Json>
          asunto: string
          candidato_id: string | null
          cc: string[]
          cco: string[]
          chopper_id: string | null
          created_at: string
          destinatario: string
          enviado_por: string | null
          error: string | null
          estado: string
          gmail_id: string | null
          id: string
          mensaje: string
          para: string[]
          plantilla_id: string | null
        }
        ComputedFields: never
        Insert: {
          adjuntos?: NonNullable<Json>
          asunto: string
          candidato_id?: string | null
          cc?: string[]
          cco?: string[]
          chopper_id?: string | null
          created_at?: string
          destinatario?: string
          enviado_por?: string | null
          error?: string | null
          estado: string
          gmail_id?: string | null
          id?: string
          mensaje?: string
          para: string[]
          plantilla_id?: string | null
        }
        Update: {
          adjuntos?: NonNullable<Json>
          asunto?: string
          candidato_id?: string | null
          cc?: string[]
          cco?: string[]
          chopper_id?: string | null
          created_at?: string
          destinatario?: string
          enviado_por?: string | null
          error?: string | null
          estado?: string
          gmail_id?: string | null
          id?: string
          mensaje?: string
          para?: string[]
          plantilla_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "correo_envios_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "candidatos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "correo_envios_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "candidatos_lista"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "correo_envios_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "correo_envios_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "correo_envios_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "correo_envios_plantilla_id_fkey"
            columns: ["plantilla_id"]
            isOneToOne: false
            referencedRelation: "correo_plantillas"
            referencedColumns: ["id"]
          },
        ]
      }
      correo_plantillas: {
        Row: {
          activo: boolean
          anexos: string[]
          asunto: string
          cc: string[]
          created_at: string
          created_by: string | null
          id: string
          mensaje: string
          nombre: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          anexos?: string[]
          asunto?: string
          cc?: string[]
          created_at?: string
          created_by?: string | null
          id?: string
          mensaje?: string
          nombre: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          anexos?: string[]
          asunto?: string
          cc?: string[]
          created_at?: string
          created_by?: string | null
          id?: string
          mensaje?: string
          nombre?: string
          updated_at?: string
        }
        Relationships: []
      }
      debt_cuotas: {
        Row: {
          created_at: string
          debt_id: string
          fecha: string
          id: string
          monto: number
          numero: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          debt_id: string
          fecha: string
          id?: string
          monto: number
          numero: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          debt_id?: string
          fecha?: string
          id?: string
          monto?: number
          numero?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_cuotas_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_cuotas_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      debts: {
        Row: {
          chopper_id: string
          codigo: string
          concepto: string
          created_at: string
          cuotas_previas: number
          estado_bolso: string | null
          fecha_inicio: string
          fecha_primera_cuota: string | null
          frecuencia_cuotas: string | null
          id: string
          monto_total: number
          notas: string
          numero_cuotas: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chopper_id: string
          codigo: string
          concepto: string
          created_at?: string
          cuotas_previas?: number
          estado_bolso?: string | null
          fecha_inicio?: string
          fecha_primera_cuota?: string | null
          frecuencia_cuotas?: string | null
          id?: string
          monto_total: number
          notas?: string
          numero_cuotas?: number | null
          updated_at?: string
        }
        Update: {
          chopper_id?: string
          codigo?: string
          concepto?: string
          created_at?: string
          cuotas_previas?: number
          estado_bolso?: string | null
          fecha_inicio?: string
          fecha_primera_cuota?: string | null
          frecuencia_cuotas?: string | null
          id?: string
          monto_total?: number
          notas?: string
          numero_cuotas?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "debts_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      documento_modelos: {
        Row: {
          activo: boolean
          archivo_nombre: string
          archivo_path: string
          campos: string[]
          created_at: string
          created_by: string | null
          descripcion: string
          id: string
          nombre: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          archivo_nombre: string
          archivo_path: string
          campos?: string[]
          created_at?: string
          created_by?: string | null
          descripcion?: string
          id?: string
          nombre: string
          tipo?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          archivo_nombre?: string
          archivo_path?: string
          campos?: string[]
          created_at?: string
          created_by?: string | null
          descripcion?: string
          id?: string
          nombre?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: []
      }
      entregas_kit: {
        Row: {
          chopper_id: string
          deuda_id: string | null
          fecha: string
          id: string
          nota: string
          registrado_por: string | null
          talla_camisa: string
          talla_chaqueta: string | null
        }
        ComputedFields: never
        Insert: {
          chopper_id: string
          deuda_id?: string | null
          fecha?: string
          id: string
          nota?: string
          registrado_por?: string | null
          talla_camisa: string
          talla_chaqueta?: string | null
        }
        Update: {
          chopper_id?: string
          deuda_id?: string | null
          fecha?: string
          id?: string
          nota?: string
          registrado_por?: string | null
          talla_camisa?: string
          talla_chaqueta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entregas_kit_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entregas_kit_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entregas_kit_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "entregas_kit_deuda_id_fkey"
            columns: ["deuda_id"]
            isOneToOne: true
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entregas_kit_deuda_id_fkey"
            columns: ["deuda_id"]
            isOneToOne: true
            referencedRelation: "debts_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      entrevistas: {
        Row: {
          alertas: string[]
          candidato_id: string
          decision_final: string | null
          decision_sugerida: string | null
          entrevistador: string | null
          estado: string
          finalizada_en: string | null
          id: string
          iniciada_en: string
          motivo: string
          puntajes: NonNullable<Json>
          respuestas: NonNullable<Json>
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alertas?: string[]
          candidato_id: string
          decision_final?: string | null
          decision_sugerida?: string | null
          entrevistador?: string | null
          estado?: string
          finalizada_en?: string | null
          id?: string
          iniciada_en?: string
          motivo?: string
          puntajes?: NonNullable<Json>
          respuestas?: NonNullable<Json>
          total?: number
          updated_at?: string
        }
        Update: {
          alertas?: string[]
          candidato_id?: string
          decision_final?: string | null
          decision_sugerida?: string | null
          entrevistador?: string | null
          estado?: string
          finalizada_en?: string | null
          id?: string
          iniciada_en?: string
          motivo?: string
          puntajes?: NonNullable<Json>
          respuestas?: NonNullable<Json>
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "entrevistas_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: true
            referencedRelation: "candidatos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entrevistas_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: true
            referencedRelation: "candidatos_lista"
            referencedColumns: ["id"]
          },
        ]
      }
      estandares_tiempo: {
        Row: {
          created_at: string
          id: string
          max_caja_min: number
          max_llegada_min: number
          max_min_por_producto: number
          meta_caja_min: number
          meta_llegada_min: number
          meta_min_por_producto: number
          nota_llegada_carro: string
          updated_at: string
          vigente_desde: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          max_caja_min: number
          max_llegada_min: number
          max_min_por_producto: number
          meta_caja_min: number
          meta_llegada_min: number
          meta_min_por_producto: number
          nota_llegada_carro?: string
          updated_at?: string
          vigente_desde: string
        }
        Update: {
          created_at?: string
          id?: string
          max_caja_min?: number
          max_llegada_min?: number
          max_min_por_producto?: number
          meta_caja_min?: number
          meta_llegada_min?: number
          meta_min_por_producto?: number
          nota_llegada_carro?: string
          updated_at?: string
          vigente_desde?: string
        }
        Relationships: []
      }
      faltantes_notificados: {
        Row: {
          comercio: string
          id: string
          notificado_at: string
          notificado_por: string | null
          producto_clave: string
          veces: number
        }
        ComputedFields: never
        Insert: {
          comercio: string
          id?: string
          notificado_at?: string
          notificado_por?: string | null
          producto_clave: string
          veces: number
        }
        Update: {
          comercio?: string
          id?: string
          notificado_at?: string
          notificado_por?: string | null
          producto_clave?: string
          veces?: number
        }
        Relationships: []
      }
      feedbacks: {
        Row: {
          canal: string | null
          chopper_id: string
          created_at: string
          enviado_at: string | null
          enviado_por: string | null
          estado: string
          generado_por: string | null
          id: string
          pdf_path: string | null
          periodo_fin: string
          periodo_inicio: string
          texto: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canal?: string | null
          chopper_id: string
          created_at?: string
          enviado_at?: string | null
          enviado_por?: string | null
          estado?: string
          generado_por?: string | null
          id?: string
          pdf_path?: string | null
          periodo_fin: string
          periodo_inicio: string
          texto?: string
          updated_at?: string
        }
        Update: {
          canal?: string | null
          chopper_id?: string
          created_at?: string
          enviado_at?: string | null
          enviado_por?: string | null
          estado?: string
          generado_por?: string | null
          id?: string
          pdf_path?: string | null
          periodo_fin?: string
          periodo_inicio?: string
          texto?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedbacks_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedbacks_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedbacks_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      importaciones_pedidos: {
        Row: {
          actualizados: number
          created_at: string
          id: string
          nuevos: number
          sin_chopper: number
          total: number
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          actualizados: number
          created_at?: string
          id?: string
          nuevos: number
          sin_chopper: number
          total: number
          usuario?: string | null
        }
        Update: {
          actualizados?: number
          created_at?: string
          id?: string
          nuevos?: number
          sin_chopper?: number
          total?: number
          usuario?: string | null
        }
        Relationships: []
      }
      incidencias: {
        Row: {
          cargo_usd: number
          caso_manual: string | null
          chopper_id: string
          codigo_pedido: string | null
          consecuencia: string
          created_at: string
          descripcion: string
          estado: string
          gravedad: string
          id: string
          justificacion_id: string | null
          ocurrido_at: string
          origen: string | null
          pedido_id: string | null
          regimen: string
          registrado_por: string | null
          registrado_por_externo: string | null
          reporto_a_tiempo: boolean
          resolucion: string
          responsable: string | null
          resuelta_at: string | null
          suspension: boolean
          tipo: string
          updated_at: string
          vez: number | null
        }
        ComputedFields: never
        Insert: {
          cargo_usd?: number
          caso_manual?: string | null
          chopper_id: string
          codigo_pedido?: string | null
          consecuencia?: string
          created_at?: string
          descripcion: string
          estado?: string
          gravedad?: string
          id?: string
          justificacion_id?: string | null
          ocurrido_at?: string
          origen?: string | null
          pedido_id?: string | null
          regimen?: string
          registrado_por?: string | null
          registrado_por_externo?: string | null
          reporto_a_tiempo?: boolean
          resolucion?: string
          responsable?: string | null
          resuelta_at?: string | null
          suspension?: boolean
          tipo: string
          updated_at?: string
          vez?: number | null
        }
        Update: {
          cargo_usd?: number
          caso_manual?: string | null
          chopper_id?: string
          codigo_pedido?: string | null
          consecuencia?: string
          created_at?: string
          descripcion?: string
          estado?: string
          gravedad?: string
          id?: string
          justificacion_id?: string | null
          ocurrido_at?: string
          origen?: string | null
          pedido_id?: string | null
          regimen?: string
          registrado_por?: string | null
          registrado_por_externo?: string | null
          reporto_a_tiempo?: boolean
          resolucion?: string
          responsable?: string | null
          resuelta_at?: string | null
          suspension?: boolean
          tipo?: string
          updated_at?: string
          vez?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "incidencias_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "incidencias_justificacion_id_fkey"
            columns: ["justificacion_id"]
            isOneToOne: true
            referencedRelation: "justificaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_justificacion_id_fkey"
            columns: ["justificacion_id"]
            isOneToOne: true
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["justificacion_id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "comentarios_temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders_tiempos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_calidad_datos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_cancelados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_reales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["pedido_id"]
          },
          {
            foreignKeyName: "incidencias_tipo_fkey"
            columns: ["tipo"]
            isOneToOne: false
            referencedRelation: "tipos_incidencia"
            referencedColumns: ["nombre"]
          },
        ]
      }
      inventario_movimientos: {
        Row: {
          cantidad: number
          chopper_id: string | null
          created_at: string
          destino_id: string | null
          deuda_id: string | null
          fecha: string
          id: string
          motivo_merma: string | null
          nota: string
          origen_id: string | null
          producto_id: string
          registrado_por: string | null
          saldo_destino: number | null
          saldo_origen: number | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          cantidad: number
          chopper_id?: string | null
          created_at?: string
          destino_id?: string | null
          deuda_id?: string | null
          fecha?: string
          id?: string
          motivo_merma?: string | null
          nota?: string
          origen_id?: string | null
          producto_id: string
          registrado_por?: string | null
          saldo_destino?: number | null
          saldo_origen?: number | null
          tipo: string
        }
        Update: {
          cantidad?: number
          chopper_id?: string | null
          created_at?: string
          destino_id?: string | null
          deuda_id?: string | null
          fecha?: string
          id?: string
          motivo_merma?: string | null
          nota?: string
          origen_id?: string | null
          producto_id?: string
          registrado_por?: string | null
          saldo_destino?: number | null
          saldo_origen?: number | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventario_movimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_destino_id_fkey"
            columns: ["destino_id"]
            isOneToOne: false
            referencedRelation: "stock_buffers"
            referencedColumns: ["ubicacion_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_destino_id_fkey"
            columns: ["destino_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["ubicacion_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_destino_id_fkey"
            columns: ["destino_id"]
            isOneToOne: false
            referencedRelation: "stock_saldos"
            referencedColumns: ["ubicacion_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_destino_id_fkey"
            columns: ["destino_id"]
            isOneToOne: false
            referencedRelation: "stock_ubicaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimientos_deuda_id_fkey"
            columns: ["deuda_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimientos_deuda_id_fkey"
            columns: ["deuda_id"]
            isOneToOne: false
            referencedRelation: "debts_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimientos_origen_id_fkey"
            columns: ["origen_id"]
            isOneToOne: false
            referencedRelation: "stock_buffers"
            referencedColumns: ["ubicacion_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_origen_id_fkey"
            columns: ["origen_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["ubicacion_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_origen_id_fkey"
            columns: ["origen_id"]
            isOneToOne: false
            referencedRelation: "stock_saldos"
            referencedColumns: ["ubicacion_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_origen_id_fkey"
            columns: ["origen_id"]
            isOneToOne: false
            referencedRelation: "stock_ubicaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_buffers"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_conciliacion"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_saldos"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "inventario_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_sede"
            referencedColumns: ["producto_id"]
          },
        ]
      }
      justificaciones: {
        Row: {
          actualizado_at: string
          actualizado_por: string | null
          adjunto_path: string | null
          creado_at: string
          creado_por: string | null
          detalle: string
          estado: string
          etapa: string
          id: string
          motivo_id: string | null
          pedido_id: string
        }
        ComputedFields: never
        Insert: {
          actualizado_at?: string
          actualizado_por?: string | null
          adjunto_path?: string | null
          creado_at?: string
          creado_por?: string | null
          detalle?: string
          estado?: string
          etapa: string
          id?: string
          motivo_id?: string | null
          pedido_id: string
        }
        Update: {
          actualizado_at?: string
          actualizado_por?: string | null
          adjunto_path?: string | null
          creado_at?: string
          creado_por?: string | null
          detalle?: string
          estado?: string
          etapa?: string
          id?: string
          motivo_id?: string | null
          pedido_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "justificaciones_motivo_id_fkey"
            columns: ["motivo_id"]
            isOneToOne: false
            referencedRelation: "motivos_demora"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "justificaciones_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "comentarios_temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "justificaciones_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "justificaciones_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders_tiempos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "justificaciones_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_calidad_datos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "justificaciones_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_cancelados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "justificaciones_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "justificaciones_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_reales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "justificaciones_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["pedido_id"]
          },
        ]
      }
      manual_feedbacks: {
        Row: {
          autor: string | null
          chopper_id: string
          codigo_pedido: string | null
          created_at: string
          descripcion: string
          fecha: string
          id: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          autor?: string | null
          chopper_id: string
          codigo_pedido?: string | null
          created_at?: string
          descripcion: string
          fecha?: string
          id?: string
          tipo: string
          updated_at?: string
        }
        Update: {
          autor?: string | null
          chopper_id?: string
          codigo_pedido?: string | null
          created_at?: string
          descripcion?: string
          fecha?: string
          id?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manual_feedbacks_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_feedbacks_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_feedbacks_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      metas_chopper: {
        Row: {
          chopper_id: string
          creado_por: string | null
          created_at: string
          id: string
          metrica: string | null
          operador: string | null
          orden: number
          semana: string
          texto: string
          updated_at: string
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          chopper_id: string
          creado_por?: string | null
          created_at?: string
          id?: string
          metrica?: string | null
          operador?: string | null
          orden: number
          semana: string
          texto: string
          updated_at?: string
          valor?: number | null
        }
        Update: {
          chopper_id?: string
          creado_por?: string | null
          created_at?: string
          id?: string
          metrica?: string | null
          operador?: string | null
          orden?: number
          semana?: string
          texto?: string
          updated_at?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "metas_chopper_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metas_chopper_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metas_chopper_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      motivos_demora: {
        Row: {
          activo: boolean
          clave: string | null
          created_at: string
          descripcion: string
          etapas: string[]
          id: string
          nombre: string
          orden: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          clave?: string | null
          created_at?: string
          descripcion?: string
          etapas?: string[]
          id?: string
          nombre: string
          orden?: number
          updated_at?: string
        }
        Update: {
          activo?: boolean
          clave?: string | null
          created_at?: string
          descripcion?: string
          etapas?: string[]
          id?: string
          nombre?: string
          orden?: number
          updated_at?: string
        }
        Relationships: []
      }
      motivos_pedido: {
        Row: {
          activo: boolean
          created_at: string
          id: string
          nombre: string
          orden: number
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          id?: string
          nombre: string
          orden?: number
          tipo: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          id?: string
          nombre?: string
          orden?: number
          tipo?: string
          updated_at?: string
        }
        Relationships: []
      }
      orders: {
        Row: {
          asignado_at: string | null
          calificacion_cliente: number | null
          cancelado: boolean
          cantidad_productos_pedidos: number | null
          cantidad_productos_surtidos: number | null
          cedula_chopper: string | null
          checkout_at: string | null
          chopper_id: string | null
          cliente_id: string | null
          codigo_pedido: string
          comentario_cliente: string | null
          comentarios_predefinidos: string | null
          comercio: string
          creado_at: string | null
          created_at: string
          distancia_km: number | null
          en_camino_at: string | null
          entregado_at: string | null
          es_prueba: boolean
          estado_origen: string | null
          id: string
          id_chopper_sistema: string | null
          inicio_picking_at: string | null
          lote_id: string | null
          lote_manual: boolean
          motivo_cancelacion: string | null
          motivo_cancelacion_catalogo: string | null
          motivo_reasignacion: string | null
          pedidos_en_lote: number
          picking_at: string | null
          posicion_en_lote: number | null
          primera_asignacion_at: string | null
          productos_eliminados: number | null
          programado_para: string | null
          reasignaciones: number
          reemplazos_aceptados: number | null
          reemplazos_ofrecidos: number | null
          reemplazos_rechazados: number | null
          temas_comentario: string[] | null
          tipo_programacion: string
          ultimo_producto_at: string | null
          updated_at: string
          vehiculo_pedido: string | null
        }
        ComputedFields: never
        Insert: {
          asignado_at?: string | null
          calificacion_cliente?: number | null
          cancelado?: boolean
          cantidad_productos_pedidos?: number | null
          cantidad_productos_surtidos?: number | null
          cedula_chopper?: string | null
          checkout_at?: string | null
          chopper_id?: string | null
          cliente_id?: string | null
          codigo_pedido: string
          comentario_cliente?: string | null
          comentarios_predefinidos?: string | null
          comercio: string
          creado_at?: string | null
          created_at?: string
          distancia_km?: number | null
          en_camino_at?: string | null
          entregado_at?: string | null
          es_prueba?: boolean
          estado_origen?: string | null
          id?: string
          id_chopper_sistema?: string | null
          inicio_picking_at?: string | null
          lote_id?: string | null
          lote_manual?: boolean
          motivo_cancelacion?: string | null
          motivo_cancelacion_catalogo?: string | null
          motivo_reasignacion?: string | null
          pedidos_en_lote?: number
          picking_at?: string | null
          posicion_en_lote?: number | null
          primera_asignacion_at?: string | null
          productos_eliminados?: number | null
          programado_para?: string | null
          reasignaciones?: number
          reemplazos_aceptados?: number | null
          reemplazos_ofrecidos?: number | null
          reemplazos_rechazados?: number | null
          temas_comentario?: string[] | null
          tipo_programacion: string
          ultimo_producto_at?: string | null
          updated_at?: string
          vehiculo_pedido?: string | null
        }
        Update: {
          asignado_at?: string | null
          calificacion_cliente?: number | null
          cancelado?: boolean
          cantidad_productos_pedidos?: number | null
          cantidad_productos_surtidos?: number | null
          cedula_chopper?: string | null
          checkout_at?: string | null
          chopper_id?: string | null
          cliente_id?: string | null
          codigo_pedido?: string
          comentario_cliente?: string | null
          comentarios_predefinidos?: string | null
          comercio?: string
          creado_at?: string | null
          created_at?: string
          distancia_km?: number | null
          en_camino_at?: string | null
          entregado_at?: string | null
          es_prueba?: boolean
          estado_origen?: string | null
          id?: string
          id_chopper_sistema?: string | null
          inicio_picking_at?: string | null
          lote_id?: string | null
          lote_manual?: boolean
          motivo_cancelacion?: string | null
          motivo_cancelacion_catalogo?: string | null
          motivo_reasignacion?: string | null
          pedidos_en_lote?: number
          picking_at?: string | null
          posicion_en_lote?: number | null
          primera_asignacion_at?: string | null
          productos_eliminados?: number | null
          programado_para?: string | null
          reasignaciones?: number
          reemplazos_aceptados?: number | null
          reemplazos_ofrecidos?: number | null
          reemplazos_rechazados?: number | null
          temas_comentario?: string[] | null
          tipo_programacion?: string
          ultimo_producto_at?: string | null
          updated_at?: string
          vehiculo_pedido?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      payments: {
        Row: {
          anulado: boolean
          created_at: string
          debt_id: string
          fecha: string
          id: string
          metodo: string
          monto: number
          motivo_anulacion: string | null
          nota: string
          referencia: string
          registrado_por: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anulado?: boolean
          created_at?: string
          debt_id: string
          fecha?: string
          id?: string
          metodo: string
          monto: number
          motivo_anulacion?: string | null
          nota?: string
          referencia?: string
          registrado_por?: string | null
          updated_at?: string
        }
        Update: {
          anulado?: boolean
          created_at?: string
          debt_id?: string
          fecha?: string
          id?: string
          metodo?: string
          monto?: number
          motivo_anulacion?: string | null
          nota?: string
          referencia?: string
          registrado_por?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts_resumen"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_articulos: {
        Row: {
          cantidad_pedida: number | null
          cantidad_surtida: number | null
          created_at: string
          estado: string
          id: string
          linea: number
          nombre: string
          pedido_id: string
          producto_clave: string | null
          reemplazo: string
          sku: string
        }
        ComputedFields: never
        Insert: {
          cantidad_pedida?: number | null
          cantidad_surtida?: number | null
          created_at?: string
          estado: string
          id?: string
          linea: number
          nombre?: string
          pedido_id: string
          producto_clave?: never
          reemplazo?: string
          sku?: string
        }
        Update: {
          cantidad_pedida?: number | null
          cantidad_surtida?: number | null
          created_at?: string
          estado?: string
          id?: string
          linea?: number
          nombre?: string
          pedido_id?: string
          producto_clave?: never
          reemplazo?: string
          sku?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedido_articulos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "comentarios_temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_articulos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_articulos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders_tiempos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_articulos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_calidad_datos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_articulos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_cancelados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_articulos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_articulos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_reales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_articulos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["pedido_id"]
          },
        ]
      }
      pedido_asignaciones: {
        Row: {
          actual: boolean
          chopper_id: string
          created_at: string
          desde: string | null
          hasta: string | null
          id: string
          order_id: string
          origen: string
        }
        ComputedFields: never
        Insert: {
          actual?: boolean
          chopper_id: string
          created_at?: string
          desde?: string | null
          hasta?: string | null
          id?: string
          order_id: string
          origen?: string
        }
        Update: {
          actual?: boolean
          chopper_id?: string
          created_at?: string
          desde?: string | null
          hasta?: string | null
          id?: string
          order_id?: string
          origen?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedido_asignaciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "comentarios_temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders_tiempos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_calidad_datos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_cancelados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_reales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["pedido_id"]
          },
        ]
      }
      pedido_productos: {
        Row: {
          cantidad: number
          created_at: string
          order_id: string
          producto_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cantidad: number
          created_at?: string
          order_id: string
          producto_id: string
          updated_at?: string
        }
        Update: {
          cantidad?: number
          created_at?: string
          order_id?: string
          producto_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedido_productos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "comentarios_temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_productos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_productos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders_tiempos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_productos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_calidad_datos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_productos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_cancelados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_productos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_productos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_reales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_productos_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["pedido_id"]
          },
          {
            foreignKeyName: "pedido_productos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_productos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_buffers"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "pedido_productos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "pedido_productos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_conciliacion"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "pedido_productos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_saldos"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "pedido_productos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_sede"
            referencedColumns: ["producto_id"]
          },
        ]
      }
      planes_mejora: {
        Row: {
          accion: string
          chopper_id: string
          creado_por: string | null
          created_at: string
          fecha_revision: string
          id: string
          objetivo: string
          resultado: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accion: string
          chopper_id: string
          creado_por?: string | null
          created_at?: string
          fecha_revision: string
          id?: string
          objetivo: string
          resultado?: string
          updated_at?: string
        }
        Update: {
          accion?: string
          chopper_id?: string
          creado_por?: string | null
          created_at?: string
          fecha_revision?: string
          id?: string
          objetivo?: string
          resultado?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "planes_mejora_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planes_mejora_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planes_mejora_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      productos: {
        Row: {
          activo: boolean
          bolsas_json: boolean
          buffer_soporte: number
          codigo: string
          consumo_por_pedido: number
          created_at: string
          descontar_desde: string
          id: string
          minimo_pct: number
          minimo_pct_gg: number
          nombre: string
          precio_venta: number
          sede_maximo: number
          sede_minimo: number
          tope_fijo: number
          tope_regular: number
          unidad: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          bolsas_json?: boolean
          buffer_soporte?: number
          codigo: string
          consumo_por_pedido?: number
          created_at?: string
          descontar_desde?: string
          id?: string
          minimo_pct?: number
          minimo_pct_gg?: number
          nombre: string
          precio_venta?: number
          sede_maximo?: number
          sede_minimo?: number
          tope_fijo?: number
          tope_regular?: number
          unidad?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          bolsas_json?: boolean
          buffer_soporte?: number
          codigo?: string
          consumo_por_pedido?: number
          created_at?: string
          descontar_desde?: string
          id?: string
          minimo_pct?: number
          minimo_pct_gg?: number
          nombre?: string
          precio_venta?: number
          sede_maximo?: number
          sede_minimo?: number
          tope_fijo?: number
          tope_regular?: number
          unidad?: string
          updated_at?: string
        }
        Relationships: []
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
        ComputedFields: never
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
      proveedor_contactos: {
        Row: {
          created_at: string
          fecha: string
          id: string
          medio: string
          proveedor_id: string
          registrado_por: string | null
          resumen: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fecha?: string
          id?: string
          medio: string
          proveedor_id: string
          registrado_por?: string | null
          resumen: string
        }
        Update: {
          created_at?: string
          fecha?: string
          id?: string
          medio?: string
          proveedor_id?: string
          registrado_por?: string | null
          resumen?: string
        }
        Relationships: [
          {
            foreignKeyName: "proveedor_contactos_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores_uniformes"
            referencedColumns: ["id"]
          },
        ]
      }
      proveedores_uniformes: {
        Row: {
          activo: boolean
          contacto_nombre: string
          created_at: string
          direccion: string
          email: string
          id: string
          nombre: string
          notas: string
          pedido_minimo: number | null
          precio_bolso: number | null
          precio_camisa: number | null
          precio_chaqueta: number | null
          productos: string[]
          telefono: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          contacto_nombre?: string
          created_at?: string
          direccion?: string
          email?: string
          id?: string
          nombre: string
          notas?: string
          pedido_minimo?: number | null
          precio_bolso?: number | null
          precio_camisa?: number | null
          precio_chaqueta?: number | null
          productos?: string[]
          telefono?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          contacto_nombre?: string
          created_at?: string
          direccion?: string
          email?: string
          id?: string
          nombre?: string
          notas?: string
          pedido_minimo?: number | null
          precio_bolso?: number | null
          precio_camisa?: number | null
          precio_chaqueta?: number | null
          productos?: string[]
          telefono?: string
          updated_at?: string
        }
        Relationships: []
      }
      query_pedidos: {
        Row: {
          creado_por: string | null
          created_at: string
          id: string
          nota: string
          texto: string
          version: number
        }
        ComputedFields: never
        Insert: {
          creado_por?: string | null
          created_at?: string
          id?: string
          nota: string
          texto: string
          version: number
        }
        Update: {
          creado_por?: string | null
          created_at?: string
          id?: string
          nota?: string
          texto?: string
          version?: number
        }
        Relationships: []
      }
      reclutamiento_etapas: {
        Row: {
          color: string
          created_at: string
          descripcion: string
          en_proceso: boolean
          id: string
          inicial: boolean
          nombre: string
          orden: number
          palabras_clave: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          descripcion?: string
          en_proceso?: boolean
          id?: string
          inicial?: boolean
          nombre: string
          orden?: number
          palabras_clave?: string[]
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          descripcion?: string
          en_proceso?: boolean
          id?: string
          inicial?: boolean
          nombre?: string
          orden?: number
          palabras_clave?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      reclutamiento_fuente: {
        Row: {
          activa: boolean
          filas_leidas: number
          id: number
          ultima_fecha_hoja: string | null
          ultima_sincronizacion: string | null
          ultimo_mensaje: string
          ultimo_ok: boolean | null
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          filas_leidas?: number
          id?: number
          ultima_fecha_hoja?: string | null
          ultima_sincronizacion?: string | null
          ultimo_mensaje?: string
          ultimo_ok?: boolean | null
          updated_at?: string
          url?: string
        }
        Update: {
          activa?: boolean
          filas_leidas?: number
          id?: number
          ultima_fecha_hoja?: string | null
          ultima_sincronizacion?: string | null
          ultimo_mensaje?: string
          ultimo_ok?: boolean | null
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      reconocimientos: {
        Row: {
          chopper_id: string
          created_at: string
          id: string
          mes: string
          nivel: string | null
          nota: string
          otorgado_por: string | null
          pedidos_fuera_turno: number | null
          posicion: number | null
          reconocimiento: string
          score: number | null
        }
        ComputedFields: never
        Insert: {
          chopper_id: string
          created_at?: string
          id?: string
          mes: string
          nivel?: string | null
          nota?: string
          otorgado_por?: string | null
          pedidos_fuera_turno?: number | null
          posicion?: number | null
          reconocimiento: string
          score?: number | null
        }
        Update: {
          chopper_id?: string
          created_at?: string
          id?: string
          mes?: string
          nivel?: string | null
          nota?: string
          otorgado_por?: string | null
          pedidos_fuera_turno?: number | null
          posicion?: number | null
          reconocimiento?: string
          score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "reconocimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reconocimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reconocimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      reunion_enlaces: {
        Row: {
          creado_por: string
          created_at: string
          id: string
          informe: NonNullable<Json>
          revocado: boolean
          semana: string
          token_hash: string
          vence_at: string
        }
        ComputedFields: never
        Insert: {
          creado_por?: string
          created_at?: string
          id?: string
          informe: NonNullable<Json>
          revocado?: boolean
          semana: string
          token_hash: string
          vence_at?: string
        }
        Update: {
          creado_por?: string
          created_at?: string
          id?: string
          informe?: NonNullable<Json>
          revocado?: boolean
          semana?: string
          token_hash?: string
          vence_at?: string
        }
        Relationships: []
      }
      stock_conteos: {
        Row: {
          chopper_id: string | null
          contado: number
          created_at: string
          diferencia: number
          estado: string
          fecha: string
          foto_path: string | null
          id: string
          motivo: string | null
          movimiento_id: string | null
          nota: string
          nota_revision: string | null
          producto_id: string
          registrado_por: string | null
          revisado_at: string | null
          revisado_por: string | null
          saldo_sistema: number
          tipo: string
          ubicacion_id: string
        }
        ComputedFields: never
        Insert: {
          chopper_id?: string | null
          contado: number
          created_at?: string
          diferencia: number
          estado: string
          fecha?: string
          foto_path?: string | null
          id?: string
          motivo?: string | null
          movimiento_id?: string | null
          nota?: string
          nota_revision?: string | null
          producto_id: string
          registrado_por?: string | null
          revisado_at?: string | null
          revisado_por?: string | null
          saldo_sistema: number
          tipo: string
          ubicacion_id: string
        }
        Update: {
          chopper_id?: string | null
          contado?: number
          created_at?: string
          diferencia?: number
          estado?: string
          fecha?: string
          foto_path?: string | null
          id?: string
          motivo?: string | null
          movimiento_id?: string | null
          nota?: string
          nota_revision?: string | null
          producto_id?: string
          registrado_por?: string | null
          revisado_at?: string | null
          revisado_por?: string | null
          saldo_sistema?: number
          tipo?: string
          ubicacion_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_conteos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_conteos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_conteos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "stock_conteos_movimiento_id_fkey"
            columns: ["movimiento_id"]
            isOneToOne: false
            referencedRelation: "inventario_movimientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_conteos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_conteos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_buffers"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "stock_conteos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "stock_conteos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_conciliacion"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "stock_conteos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_saldos"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "stock_conteos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_sede"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "stock_conteos_ubicacion_id_fkey"
            columns: ["ubicacion_id"]
            isOneToOne: false
            referencedRelation: "stock_buffers"
            referencedColumns: ["ubicacion_id"]
          },
          {
            foreignKeyName: "stock_conteos_ubicacion_id_fkey"
            columns: ["ubicacion_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["ubicacion_id"]
          },
          {
            foreignKeyName: "stock_conteos_ubicacion_id_fkey"
            columns: ["ubicacion_id"]
            isOneToOne: false
            referencedRelation: "stock_saldos"
            referencedColumns: ["ubicacion_id"]
          },
          {
            foreignKeyName: "stock_conteos_ubicacion_id_fkey"
            columns: ["ubicacion_id"]
            isOneToOne: false
            referencedRelation: "stock_ubicaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movimientos: {
        Row: {
          anulado: boolean
          cantidad: number
          chopper_id: string
          created_at: string
          fecha: string
          id: string
          motivo_anulacion: string | null
          nota: string
          producto_id: string
          registrado_por: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anulado?: boolean
          cantidad: number
          chopper_id: string
          created_at?: string
          fecha?: string
          id?: string
          motivo_anulacion?: string | null
          nota?: string
          producto_id: string
          registrado_por?: string | null
          tipo: string
          updated_at?: string
        }
        Update: {
          anulado?: boolean
          cantidad?: number
          chopper_id?: string
          created_at?: string
          fecha?: string
          id?: string
          motivo_anulacion?: string | null
          nota?: string
          producto_id?: string
          registrado_por?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "stock_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_buffers"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "stock_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "stock_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_conciliacion"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "stock_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_saldos"
            referencedColumns: ["producto_id"]
          },
          {
            foreignKeyName: "stock_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "stock_sede"
            referencedColumns: ["producto_id"]
          },
        ]
      }
      stock_topes_individuales: {
        Row: { id: string; chopper_id: string; producto_id: string; tope: number; minimo_pct: number }
        Insert: { chopper_id: string; producto_id: string; tope: number; minimo_pct: number }
        Update: { tope?: number; minimo_pct?: number }
        Relationships: []
        ComputedFields: never
      }
      stock_ubicaciones: {
        Row: {
          activo: boolean
          chopper_id: string | null
          created_at: string
          id: string
          nombre: string
          responsable_id: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          chopper_id?: string | null
          created_at?: string
          id?: string
          nombre: string
          responsable_id?: string | null
          tipo: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          chopper_id?: string | null
          created_at?: string
          id?: string
          nombre?: string
          responsable_id?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_ubicaciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: true
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ubicaciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: true
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ubicaciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: true
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      temas_comentario: {
        Row: {
          created_at: string
          id: string
          orden: number
          palabras: string[]
          tema: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          orden?: number
          palabras?: string[]
          tema: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          orden?: number
          palabras?: string[]
          tema?: string
          updated_at?: string
        }
        Relationships: []
      }
      time_standards: {
        Row: {
          created_at: string
          etapa: string
          id: string
          maximo_min: number | null
          meta_min: number | null
          updated_at: string
          vehiculo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          etapa: string
          id?: string
          maximo_min?: number | null
          meta_min?: number | null
          updated_at?: string
          vehiculo: string
        }
        Update: {
          created_at?: string
          etapa?: string
          id?: string
          maximo_min?: number | null
          meta_min?: number | null
          updated_at?: string
          vehiculo?: string
        }
        Relationships: []
      }
      tipos_incidencia: {
        Row: {
          activo: boolean
          clase_regular: string | null
          codigo: string
          created_at: string
          descripcion: string
          disciplinaria: boolean
          gravedad: string
          id: string
          nivel_fijo: string | null
          nombre: string
          orden: number
          updated_at: string
          ventana: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          clase_regular?: string | null
          codigo?: string
          created_at?: string
          descripcion?: string
          disciplinaria?: boolean
          gravedad?: string
          id?: string
          nivel_fijo?: string | null
          nombre: string
          orden?: number
          updated_at?: string
          ventana?: string
        }
        Update: {
          activo?: boolean
          clase_regular?: string | null
          codigo?: string
          created_at?: string
          descripcion?: string
          disciplinaria?: boolean
          gravedad?: string
          id?: string
          nivel_fijo?: string | null
          nombre?: string
          orden?: number
          updated_at?: string
          ventana?: string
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
        ComputedFields: never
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
          horas_efectivas?: never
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
          horas_efectivas?: never
          id?: string
          nombre?: string
          updated_at?: string
        }
        Relationships: []
      }
      turnos_excepciones: {
        Row: {
          chopper_id: string
          created_at: string
          created_by: string | null
          fecha: string
          id: string
          motivo: string
          turno: string
        }
        ComputedFields: never
        Insert: {
          chopper_id: string
          created_at?: string
          created_by?: string | null
          fecha: string
          id?: string
          motivo?: string
          turno: string
        }
        Update: {
          chopper_id?: string
          created_at?: string
          created_by?: string | null
          fecha?: string
          id?: string
          motivo?: string
          turno?: string
        }
        Relationships: [
          {
            foreignKeyName: "turnos_excepciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turnos_excepciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turnos_excepciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "turnos_excepciones_turno_fkey"
            columns: ["turno"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["codigo"]
          },
        ]
      }
      uniforme_minimos: {
        Row: {
          minimo: number
          prenda: string
          talla: string
        }
        ComputedFields: never
        Insert: {
          minimo?: number
          prenda: string
          talla: string
        }
        Update: {
          minimo?: number
          prenda?: string
          talla?: string
        }
        Relationships: []
      }
      uniforme_movimientos: {
        Row: {
          anulado: boolean
          cantidad: number
          chopper_id: string | null
          costo_unitario: number | null
          created_at: string
          entregado_a_personal: string | null
          fecha: string
          id: string
          kit_id: string | null
          motivo_anulacion: string | null
          nota: string
          prenda: string
          proveedor_id: string | null
          registrado_por: string | null
          talla: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anulado?: boolean
          cantidad: number
          chopper_id?: string | null
          costo_unitario?: number | null
          created_at?: string
          entregado_a_personal?: string | null
          fecha?: string
          id?: string
          kit_id?: string | null
          motivo_anulacion?: string | null
          nota?: string
          prenda: string
          proveedor_id?: string | null
          registrado_por?: string | null
          talla: string
          tipo: string
          updated_at?: string
        }
        Update: {
          anulado?: boolean
          cantidad?: number
          chopper_id?: string | null
          costo_unitario?: number | null
          created_at?: string
          entregado_a_personal?: string | null
          fecha?: string
          id?: string
          kit_id?: string | null
          motivo_anulacion?: string | null
          nota?: string
          prenda?: string
          proveedor_id?: string | null
          registrado_por?: string | null
          talla?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "uniforme_movimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "uniforme_movimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "uniforme_movimientos_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "uniforme_movimientos_kit_id_fkey"
            columns: ["kit_id"]
            isOneToOne: false
            referencedRelation: "entregas_kit"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "uniforme_movimientos_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores_uniformes"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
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
      whatsapp_ajustes: {
        Row: {
          empresa: string
          firma: string
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          empresa?: string
          firma?: string
          id?: number
          updated_at?: string
        }
        Update: {
          empresa?: string
          firma?: string
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_plantillas: {
        Row: {
          clave: string
          id: string
          texto: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          clave: string
          id?: string
          texto: string
          updated_at?: string
        }
        Update: {
          clave?: string
          id?: string
          texto?: string
          updated_at?: string
        }
        Relationships: []
      }
      zonas_encuestas: {
        Row: {
          activa: boolean
          creado_por: string | null
          created_at: string
          id: string
          pregunta: string
          titulo: string
          token_hash: string
          vence_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          creado_por?: string | null
          created_at?: string
          id?: string
          pregunta: string
          titulo: string
          token_hash: string
          vence_at: string
        }
        Update: {
          activa?: boolean
          creado_por?: string | null
          created_at?: string
          id?: string
          pregunta?: string
          titulo?: string
          token_hash?: string
          vence_at?: string
        }
        Relationships: []
      }
      zonas_marcadas: {
        Row: {
          ciudad: string
          detalle: string
          id: string
          lat: number
          lng: number
          motivo: string
          radio_m: number
          respuesta_id: string
        }
        ComputedFields: never
        Insert: {
          ciudad: string
          detalle?: string
          id?: string
          lat: number
          lng: number
          motivo: string
          radio_m: number
          respuesta_id: string
        }
        Update: {
          ciudad?: string
          detalle?: string
          id?: string
          lat?: number
          lng?: number
          motivo?: string
          radio_m?: number
          respuesta_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "zonas_marcadas_respuesta_id_fkey"
            columns: ["respuesta_id"]
            isOneToOne: false
            referencedRelation: "zonas_respuestas"
            referencedColumns: ["id"]
          },
        ]
      }
      zonas_respuestas: {
        Row: {
          chopper_id: string
          comentario: string
          created_at: string
          encuesta_id: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chopper_id: string
          comentario?: string
          created_at?: string
          encuesta_id: string
          id?: string
          updated_at?: string
        }
        Update: {
          chopper_id?: string
          comentario?: string
          created_at?: string
          encuesta_id?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "zonas_respuestas_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zonas_respuestas_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zonas_respuestas_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "zonas_respuestas_encuesta_id_fkey"
            columns: ["encuesta_id"]
            isOneToOne: false
            referencedRelation: "zonas_encuestas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      candidato_etapas_detalle: {
        Row: {
          cambiado_por_nombre: string | null
          candidato_id: string | null
          etapa_anterior: string | null
          etapa_nueva: string | null
          fecha: string | null
          id: string | null
          origen: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "candidato_etapas_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "candidatos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidato_etapas_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: false
            referencedRelation: "candidatos_lista"
            referencedColumns: ["id"]
          },
        ]
      }
      candidatos_lista: {
        Row: {
          cedula: string | null
          clave: string | null
          correo: string | null
          created_at: string | null
          datos_extra: Json | null
          direccion: string | null
          documentos: Json | null
          documentos_web: Json | null
          en_excel: boolean | null
          en_proceso: boolean | null
          etapa: string | null
          etapa_excel: string | null
          etapa_orden: number | null
          evento_capacitacion: string | null
          evento_entrevista: string | null
          experiencia: boolean | null
          experiencia_detalle: string | null
          fecha_capacitacion: string | null
          fecha_entrevista: string | null
          fecha_registro: string | null
          fila_excel: number | null
          hash_excel: string | null
          id: string | null
          nombre: string | null
          notas: string | null
          origen: string | null
          telefono: string | null
          token_entrega: string | null
          updated_at: string | null
          vehiculo: string | null
          zona: string | null
          zona_asignada: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "candidatos_etapa_excel_fk"
            columns: ["etapa_excel"]
            isOneToOne: false
            referencedRelation: "reclutamiento_etapas"
            referencedColumns: ["nombre"]
          },
          {
            foreignKeyName: "candidatos_etapa_fk"
            columns: ["etapa"]
            isOneToOne: false
            referencedRelation: "reclutamiento_etapas"
            referencedColumns: ["nombre"]
          },
        ]
      }
      candidatos_por_zona: {
        Row: {
          etapa: string | null
          total: number | null
          zona: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "candidatos_etapa_fk"
            columns: ["etapa"]
            isOneToOne: false
            referencedRelation: "reclutamiento_etapas"
            referencedColumns: ["nombre"]
          },
        ]
      }
      casos_calificacion_detalle: {
        Row: {
          calificacion_cliente: number | null
          cerrado_at: string | null
          chopper_codigo: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          codigo_pedido: string | null
          comentario_cliente: string | null
          comentarios_predefinidos: string | null
          comercio: string | null
          created_at: string | null
          estado: string | null
          id: string | null
          motivo: string | null
          nota_cierre: string | null
          pedido_at: string | null
          pedido_id: string | null
          responsable: string | null
          responsable_nombre: string | null
          semana: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "comentarios_temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "orders_tiempos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "pedidos_calidad_datos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "pedidos_cancelados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "pedidos_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "pedidos_reales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casos_calificacion_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["pedido_id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      chopper_score_semanal: {
        Row: {
          a_tiempo: number | null
          asignados: number | null
          calificacion: number | null
          chopper_id: string | null
          codigo: string | null
          compromiso: number | null
          efectividad: number | null
          entregados: number | null
          fill_rate: number | null
          flota: string | null
          nivel: string | null
          nombre: string | null
          score: number | null
          semana: string | null
          servicio: number | null
          sin_confirmar: number | null
          tiempos: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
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
          rotativo_cada: number | null
          rotativo_desde: string | null
          rotativo_turno: string | null
          sab: string | null
          semana: string[] | null
          semana_desde: string | null
          tiene_camisa: boolean | null
          tipo: string | null
          updated_at: string | null
          vehiculo: string | null
          vie: string | null
          whatsapp: string | null
        }
        ComputedFields: never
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
            foreignKeyName: "choppers_rotativo_turno_fkey"
            columns: ["rotativo_turno"]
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
      clientes_investigacion_estado: {
        Row: {
          comentario: string | null
          contactado_at: string | null
          contactos: number | null
          created_at: string | null
          datos: Json | null
          email: string | null
          estado: string | null
          faltantes: string[] | null
          id: string | null
          id_externo: string | null
          intencion: number | null
          motivo: string | null
          nombre: string | null
          origen: string | null
          pedidos: number | null
          registrado_at: string | null
          respondido_at: string | null
          sin_compras: boolean | null
          telefono: string | null
          token_encuesta: string | null
          ultima_compra_at: string | null
          zona: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      comentarios_temas: {
        Row: {
          calificacion_cliente: number | null
          chopper_id: string | null
          codigo_pedido: string | null
          comentario_cliente: string | null
          comentarios_predefinidos: string | null
          id: string | null
          manual: boolean | null
          semana: string | null
          temas: string[] | null
        }
        ComputedFields: never
        Insert: {
          calificacion_cliente?: number | null
          chopper_id?: string | null
          codigo_pedido?: string | null
          comentario_cliente?: string | null
          comentarios_predefinidos?: string | null
          id?: string | null
          manual?: never
          semana?: never
          temas?: never
        }
        Update: {
          calificacion_cliente?: number | null
          chopper_id?: string | null
          codigo_pedido?: string | null
          comentario_cliente?: string | null
          comentarios_predefinidos?: string | null
          id?: string | null
          manual?: never
          semana?: never
          temas?: never
        }
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      movimientos_abonos: {
        Row: Database["public"]["Tables"]["payments"]["Row"] & {
          numero_cuotas: number | null
          monto_total: number
          acumulado: number
          saldo_anterior: number
          saldo_posterior: number
          completas: number
          anteriores: number
        }
        ComputedFields: never
        Relationships: []
      }
      debt_cuotas_estado: {
        Row: {
          pendiente: number
          chopper_codigo: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          codigo: string | null
          concepto: string | null
          debt_id: string | null
          dias_atraso: number | null
          estado: string | null
          fecha: string | null
          id: string | null
          monto: number | null
          numero: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "debt_cuotas_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_cuotas_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      debts_resumen: {
        Row: {
          total_cubierto: number
          abono_actual: number | null
          falta_cuota: number | null
          chopper_codigo: string | null
          chopper_estado: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          chopper_vehiculo: string | null
          codigo: string | null
          concepto: string | null
          created_at: string | null
          cuotas_calendario: number | null
          cuotas_pagadas: number | null
          cuotas_pendientes: number | null
          cuotas_previas: number | null
          cuotas_vencidas: number | null
          estado_bolso: string | null
          estado_deuda: string | null
          fecha_inicio: string | null
          fecha_primera_cuota: string | null
          flota: string | null
          frecuencia_cuotas: string | null
          id: string | null
          monto_pagado: number | null
          monto_total: number | null
          monto_vencido: number | null
          notas: string | null
          numero_cuotas: number | null
          pagos_registrados: number | null
          proxima_cuota: string | null
          proxima_cuota_monto: number | null
          saldo: number | null
          ultimo_pago: string | null
          updated_at: string | null
          whatsapp: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "debts_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      entrevistas_detalle: {
        Row: {
          alertas: string[] | null
          candidato_id: string | null
          decision_final: string | null
          decision_sugerida: string | null
          entrevistador: string | null
          entrevistador_nombre: string | null
          estado: string | null
          finalizada_en: string | null
          id: string | null
          iniciada_en: string | null
          motivo: string | null
          puntajes: Json | null
          respuestas: Json | null
          total: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "entrevistas_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: true
            referencedRelation: "candidatos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entrevistas_candidato_id_fkey"
            columns: ["candidato_id"]
            isOneToOne: true
            referencedRelation: "candidatos_lista"
            referencedColumns: ["id"]
          },
        ]
      }
      incidencias_detalle: {
        Row: {
          cargo_usd: number | null
          caso_manual: string | null
          chopper_codigo: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          clase_regular: string | null
          codigo_pedido: string | null
          consecuencia: string | null
          created_at: string | null
          descripcion: string | null
          disciplinaria: boolean | null
          estado: string | null
          gravedad: string | null
          id: string | null
          justificacion_id: string | null
          nivel_fijo: string | null
          ocurrido_at: string | null
          origen: string | null
          pedido_id: string | null
          regimen: string | null
          registrado_por: string | null
          registrado_por_externo: string | null
          registrado_por_nombre: string | null
          reporto_a_tiempo: boolean | null
          resolucion: string | null
          responsable: string | null
          responsable_nombre: string | null
          resuelta_at: string | null
          suspension: boolean | null
          tipo: string | null
          tipo_codigo: string | null
          updated_at: string | null
          vez: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "incidencias_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "incidencias_justificacion_id_fkey"
            columns: ["justificacion_id"]
            isOneToOne: true
            referencedRelation: "justificaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_justificacion_id_fkey"
            columns: ["justificacion_id"]
            isOneToOne: true
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["justificacion_id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "comentarios_temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "orders_tiempos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_calidad_datos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_cancelados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_reales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["pedido_id"]
          },
          {
            foreignKeyName: "incidencias_tipo_fkey"
            columns: ["tipo"]
            isOneToOne: false
            referencedRelation: "tipos_incidencia"
            referencedColumns: ["nombre"]
          },
        ]
      }
      investigacion_clientes_faltantes: {
        Row: {
          faltante: string | null
          menciones: number | null
          pct: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      investigacion_clientes_motivos: {
        Row: {
          intencion_promedio: number | null
          motivo: string | null
          pct: number | null
          respuestas: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      investigacion_clientes_resumen: {
        Row: {
          clientes: number | null
          contactados: number | null
          intencion_promedio: number | null
          pct_intencion_alta: number | null
          respuestas: number | null
          sin_compras: number | null
          tasa_respuesta: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      lotes_chopper_diario: {
        Row: {
          chopper_id: string | null
          dia: string | null
          en_lote: number | null
          entregados: number | null
          horas_lote: number | null
          horas_sin_lote: number | null
          lotes: number | null
          pedidos_lote_validos: number | null
          pedidos_sin_lote_validos: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      lotes_chopper_semanal: {
        Row: {
          chopper_id: string | null
          en_lote: number | null
          entregados: number | null
          horas_lote: number | null
          horas_sin_lote: number | null
          lotes: number | null
          pct_lote: number | null
          pedidos_lote_validos: number | null
          pedidos_sin_lote_validos: number | null
          pph_lote: number | null
          pph_sin_lote: number | null
          semana: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      lotes_grupos: {
        Row: {
          chopper_id: string | null
          dia: string | null
          en_lote: boolean | null
          grupo: string | null
          horas: number | null
          pedidos: number | null
          semana: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      modelo_entrega: {
        Row: {
          base_min: number | null
          margen: number | null
          metodo: string | null
          min_por_km: number | null
          pedidos_muestra: number | null
          vehiculo: string | null
          velocidad_mediana_kmh: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      orders_tiempos: {
        Row: {
          asignado_at: string | null
          caja_pago: number | null
          calificacion_cliente: number | null
          cancelado: boolean | null
          cantidad_productos_pedidos: number | null
          cantidad_productos_surtidos: number | null
          cedula_chopper: string | null
          checkout_at: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          cliente_id: string | null
          codigo_pedido: string | null
          cola_justificable: boolean | null
          comentario_cliente: string | null
          comercio: string | null
          creado_at: string | null
          created_at: string | null
          distancia_km: number | null
          en_camino_at: string | null
          entrega_cliente: number | null
          entrega_desvio: number | null
          entrega_esperada: number | null
          entrega_evaluada: boolean | null
          entrega_maxima: number | null
          entregado_at: string | null
          es_prueba: boolean | null
          espera_asignacion: number | null
          espera_cola_min: number | null
          espera_inicio_picking: number | null
          estado_entrega: string | null
          estado_origen: string | null
          estado_puntualidad: string | null
          fill_rate: number | null
          fin_anterior_at: string | null
          fin_seleccion_estimado: boolean | null
          flota: string | null
          id: string | null
          id_chopper_sistema: string | null
          inicio_picking_at: string | null
          llegada_comercio: number | null
          lote_id: string | null
          min_por_producto: number | null
          mismo_comercio: boolean | null
          motivo_cancelacion: string | null
          pedidos_en_lote: number | null
          picking_at: string | null
          posicion_en_lote: number | null
          primera_asignacion_at: string | null
          productos_eliminados: number | null
          productos_recogidos: number | null
          programado_para: string | null
          puntualidad_min: number | null
          reasignaciones: number | null
          reasignado: boolean | null
          reemplazos_aceptados: number | null
          reemplazos_ofrecidos: number | null
          seleccion_estimada: boolean | null
          seleccion_productos: number | null
          tiempo_picking: number | null
          tiempo_reasignacion: number | null
          tiempo_total: number | null
          tipo_programacion: string | null
          traslado_estimado: boolean | null
          traslado_min: number | null
          updated_at: string | null
          vehiculo: string | null
          velocidad_kmh: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      pedidos_calidad_datos: {
        Row: {
          cedula_chopper: string | null
          chopper_codigo: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          codigo_pedido: string | null
          comercio: string | null
          entregado_at: string | null
          es_prueba: boolean | null
          estado_origen: string | null
          fecha: string | null
          id: string | null
          id_chopper_sistema: string | null
          pendiente_24h: boolean | null
          sin_chopper: boolean | null
          tiempos_incompletos: boolean | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      pedidos_cancelados: {
        Row: {
          chopper_codigo: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          codigo_pedido: string | null
          comercio: string | null
          fecha: string | null
          flota: string | null
          id: string | null
          mes: string | null
          motivo: string | null
          semana: string | null
          sin_fondos: boolean | null
          tipo_programacion: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      pedidos_feedback: {
        Row: {
          asignado_at: string | null
          avisos: string | null
          caja: number | null
          calificacion_cliente: number | null
          cancelado: boolean | null
          checkout_at: string | null
          chopper_codigo: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          cliente_id: string | null
          codigo_pedido: string | null
          cola_justificable: boolean | null
          comentario_cliente: string | null
          comentarios_predefinidos: string | null
          comercio: string | null
          creado_at: string | null
          dia: string | null
          distancia_km: number | null
          en_camino_at: string | null
          entrega: number | null
          entrega_desvio_min: number | null
          entrega_esperada_min: number | null
          entrega_evaluada: boolean | null
          entregado_at: string | null
          es_prueba: boolean | null
          espera_asignacion: number | null
          espera_cola_min: number | null
          espera_inicio: number | null
          estado_origen: string | null
          estado_puntualidad: string | null
          fill_rate: number | null
          fin_anterior_at: string | null
          fin_seleccion_origen: string | null
          flota: string | null
          id: string | null
          inicio_picking_at: string | null
          llegada_comercio: number | null
          llegada_comercio_at: string | null
          lote_id: string | null
          min_por_producto: number | null
          mismo_comercio: boolean | null
          motivo_cancelacion: string | null
          pedidos_en_lote: number | null
          posicion_en_lote: number | null
          productos_eliminados: number | null
          productos_pedidos: number | null
          productos_seleccion: number | null
          productos_surtidos: number | null
          programado_para: string | null
          puntualidad_min: number | null
          reasignaciones: number | null
          reasignado: boolean | null
          reemplazos_aceptados: number | null
          reemplazos_ofrecidos: number | null
          reemplazos_rechazados: number | null
          revisar: string | null
          seleccion: number | null
          seleccion_estimada: boolean | null
          tardanzas: Json | null
          tipo_chopper: string | null
          tipo_programacion: string | null
          total: number | null
          traslado_min: number | null
          ultimo_producto_at: string | null
          vehiculo_pedido: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      pedidos_por_zona_semanal: {
        Row: {
          entregados: number | null
          pedidos: number | null
          semana: string | null
          zona: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      pedidos_reales: {
        Row: {
          asignado_at: string | null
          calificacion_cliente: number | null
          cancelado: boolean | null
          cantidad_productos_pedidos: number | null
          cantidad_productos_surtidos: number | null
          cedula_chopper: string | null
          checkout_at: string | null
          chopper_id: string | null
          cliente_id: string | null
          codigo_pedido: string | null
          comentario_cliente: string | null
          comentarios_predefinidos: string | null
          comercio: string | null
          creado_at: string | null
          created_at: string | null
          distancia_km: number | null
          en_camino_at: string | null
          entregado_at: string | null
          es_prueba: boolean | null
          estado_origen: string | null
          id: string | null
          id_chopper_sistema: string | null
          inicio_picking_at: string | null
          lote_id: string | null
          lote_manual: boolean | null
          motivo_cancelacion: string | null
          motivo_cancelacion_catalogo: string | null
          motivo_reasignacion: string | null
          pedidos_en_lote: number | null
          picking_at: string | null
          posicion_en_lote: number | null
          primera_asignacion_at: string | null
          productos_eliminados: number | null
          programado_para: string | null
          reasignaciones: number | null
          reemplazos_aceptados: number | null
          reemplazos_ofrecidos: number | null
          reemplazos_rechazados: number | null
          temas_comentario: string[] | null
          tipo_programacion: string | null
          ultimo_producto_at: string | null
          updated_at: string | null
          vehiculo_pedido: string | null
        }
        ComputedFields: never
        Insert: {
          asignado_at?: string | null
          calificacion_cliente?: number | null
          cancelado?: boolean | null
          cantidad_productos_pedidos?: number | null
          cantidad_productos_surtidos?: number | null
          cedula_chopper?: string | null
          checkout_at?: string | null
          chopper_id?: string | null
          cliente_id?: string | null
          codigo_pedido?: string | null
          comentario_cliente?: string | null
          comentarios_predefinidos?: string | null
          comercio?: string | null
          creado_at?: string | null
          created_at?: string | null
          distancia_km?: number | null
          en_camino_at?: string | null
          entregado_at?: string | null
          es_prueba?: boolean | null
          estado_origen?: string | null
          id?: string | null
          id_chopper_sistema?: string | null
          inicio_picking_at?: string | null
          lote_id?: string | null
          lote_manual?: boolean | null
          motivo_cancelacion?: string | null
          motivo_cancelacion_catalogo?: string | null
          motivo_reasignacion?: string | null
          pedidos_en_lote?: number | null
          picking_at?: string | null
          posicion_en_lote?: number | null
          primera_asignacion_at?: string | null
          productos_eliminados?: number | null
          programado_para?: string | null
          reasignaciones?: number | null
          reemplazos_aceptados?: number | null
          reemplazos_ofrecidos?: number | null
          reemplazos_rechazados?: number | null
          temas_comentario?: string[] | null
          tipo_programacion?: string | null
          ultimo_producto_at?: string | null
          updated_at?: string | null
          vehiculo_pedido?: string | null
        }
        Update: {
          asignado_at?: string | null
          calificacion_cliente?: number | null
          cancelado?: boolean | null
          cantidad_productos_pedidos?: number | null
          cantidad_productos_surtidos?: number | null
          cedula_chopper?: string | null
          checkout_at?: string | null
          chopper_id?: string | null
          cliente_id?: string | null
          codigo_pedido?: string | null
          comentario_cliente?: string | null
          comentarios_predefinidos?: string | null
          comercio?: string | null
          creado_at?: string | null
          created_at?: string | null
          distancia_km?: number | null
          en_camino_at?: string | null
          entregado_at?: string | null
          es_prueba?: boolean | null
          estado_origen?: string | null
          id?: string | null
          id_chopper_sistema?: string | null
          inicio_picking_at?: string | null
          lote_id?: string | null
          lote_manual?: boolean | null
          motivo_cancelacion?: string | null
          motivo_cancelacion_catalogo?: string | null
          motivo_reasignacion?: string | null
          pedidos_en_lote?: number | null
          picking_at?: string | null
          posicion_en_lote?: number | null
          primera_asignacion_at?: string | null
          productos_eliminados?: number | null
          programado_para?: string | null
          reasignaciones?: number | null
          reemplazos_aceptados?: number | null
          reemplazos_ofrecidos?: number | null
          reemplazos_rechazados?: number | null
          temas_comentario?: string[] | null
          tipo_programacion?: string | null
          ultimo_producto_at?: string | null
          updated_at?: string | null
          vehiculo_pedido?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      productos_no_encontrados_alertas: {
        Row: {
          comercio: string | null
          comercio_id: string | null
          dias: number | null
          nombre: string | null
          pedidos: string[] | null
          pendiente_aviso: boolean | null
          primera: string | null
          producto_clave: string | null
          sku: string | null
          ultima: string | null
          ultimo_aviso: string | null
          umbral: number | null
          veces: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      query_pedidos_detalle: {
        Row: {
          creado_por: string | null
          creado_por_nombre: string | null
          created_at: string | null
          id: string | null
          nota: string | null
          texto: string | null
          version: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      reasignaciones_soltadas: {
        Row: {
          chopper_codigo: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          codigo_pedido: string | null
          comercio: string | null
          dia: string | null
          flota: string | null
          motivo: string | null
          nuevo_chopper_id: string | null
          nuevo_chopper_nombre: string | null
          order_id: string | null
          semana: string | null
          soltado_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["nuevo_chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["nuevo_chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["nuevo_chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "comentarios_temas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders_tiempos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_calidad_datos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_cancelados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pedidos_reales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_asignaciones_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "tardanzas_pedido"
            referencedColumns: ["pedido_id"]
          },
        ]
      }
      resumen_cancelaciones: {
        Row: {
          cancelados: number | null
          pedidos: number | null
          porcentaje_cancelados: number | null
          sin_fondos: number | null
          tipo_programacion: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      resumen_cancelaciones_mensual: {
        Row: {
          cancelados: number | null
          mes: string | null
          pedidos: number | null
          porcentaje_cancelados: number | null
          sin_fondos: number | null
          tipo_programacion: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      resumen_cancelaciones_semanal: {
        Row: {
          cancelados: number | null
          pedidos: number | null
          porcentaje_cancelados: number | null
          semana: string | null
          sin_fondos: number | null
          tipo_programacion: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      resumen_entregas: {
        Row: {
          con_otro_estado: number | null
          entregados: number | null
          mediana_min: number | null
          promedio_min: number | null
          sin_estado_origen: number | null
          sin_tiempo_valido: number | null
          tipo_programacion: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      resumen_entregas_mensual: {
        Row: {
          con_otro_estado: number | null
          entregados: number | null
          mediana_min: number | null
          mes: string | null
          promedio_min: number | null
          sin_estado_origen: number | null
          sin_tiempo_valido: number | null
          tipo_programacion: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      resumen_entregas_semanal: {
        Row: {
          con_otro_estado: number | null
          entregados: number | null
          mediana_min: number | null
          promedio_min: number | null
          semana: string | null
          sin_estado_origen: number | null
          sin_tiempo_valido: number | null
          tipo_programacion: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      resumen_estados_excluidos: {
        Row: {
          estado_origen: string | null
          pedidos: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      resumen_estados_excluidos_mensual: {
        Row: {
          estado_origen: string | null
          mes: string | null
          pedidos: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      resumen_estados_excluidos_semanal: {
        Row: {
          estado_origen: string | null
          pedidos: number | null
          semana: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      resumen_etapas_mensual: {
        Row: {
          caja_pago: number | null
          caja_pago_sin_justificadas: number | null
          entrega_cliente: number | null
          entrega_cliente_sin_justificadas: number | null
          espera_asignacion: number | null
          llegada_comercio: number | null
          llegada_comercio_sin_justificadas: number | null
          mes: string | null
          min_por_producto: number | null
          pedidos_justificados: number | null
          reasignados: number | null
          seleccion_productos: number | null
          seleccion_productos_sin_justificadas: number | null
          tiempo_reasignacion: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      resumen_etapas_semanal: {
        Row: {
          caja_pago: number | null
          caja_pago_sin_justificadas: number | null
          entrega_cliente: number | null
          entrega_cliente_sin_justificadas: number | null
          espera_asignacion: number | null
          llegada_comercio: number | null
          llegada_comercio_sin_justificadas: number | null
          min_por_producto: number | null
          pedidos_justificados: number | null
          reasignados: number | null
          seleccion_productos: number | null
          seleccion_productos_sin_justificadas: number | null
          semana: string | null
          tiempo_reasignacion: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      reunion_choppers_semanal: {
        Row: {
          asap: number | null
          asap_min: number | null
          caja_pago: number | null
          calificacion: number | null
          cancelados: number | null
          chopper_id: string | null
          codigo: string | null
          entrega_cliente: number | null
          entregados: number | null
          fill_rate: number | null
          flota: string | null
          llegada_comercio: number | null
          nombre: string | null
          otros: number | null
          participacion: number | null
          pedidos: number | null
          programados: number | null
          programados_a_tiempo: number | null
          programados_con_hora: number | null
          programados_min: number | null
          puntualidad_pct: number | null
          reasignados: number | null
          seleccion_productos: number | null
          semana: string | null
          vehiculo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      stock_buffers: {
        Row: {
          activo: boolean | null
          buffer_soporte: number | null
          cantidad_salida: number | null
          en_revision: number | null
          entregado_desde_salida: number | null
          horas_sin_arqueo: number | null
          nombre: string | null
          producto_codigo: string | null
          producto_id: string | null
          producto_nombre: string | null
          responsable_email: string | null
          responsable_id: string | null
          responsable_nombre: string | null
          saldo: number | null
          ubicacion_id: string | null
          ultima_salida: string | null
          ultimo_arqueo: string | null
          unidad: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      stock_choppers: {
        Row: {
          personalizado: boolean | null
          ajustes: number | null
          cargado: number | null
          chopper_codigo: string | null
          chopper_estado: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          chopper_tipo: string | null
          ciudad: string | null
          consumido: number | null
          devuelto: number | null
          dias_sin_conteo: number | null
          disponible: number | null
          estado_stock: string | null
          flota: string | null
          merma: number | null
          minimo: number | null
          minimo_pct: number | null
          para_tope: number | null
          porcentaje: number | null
          precio_venta: number | null
          producto_activo: boolean | null
          producto_codigo: string | null
          producto_id: string | null
          producto_nombre: string | null
          saldo_inicial: number | null
          tope: number | null
          ubicacion_id: string | null
          ultima_actividad: string | null
          ultimo_conteo: string | null
          unidad: string | null
          vehiculo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      stock_conciliacion: {
        Row: {
          ajustes: number | null
          buffers: number | null
          choppers: number | null
          consumo: number | null
          diferencia: number | null
          en_ubicaciones: number | null
          esperado: number | null
          ingresado: number | null
          mermas: number | null
          producto_codigo: string | null
          producto_id: string | null
          producto_nombre: string | null
          punto: number | null
          saldo_inicial: number | null
          sede: number | null
          unidad: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      stock_historial: {
        Row: {
          cancelado: boolean | null
          cantidad: number | null
          chopper_id: string | null
          codigo_pedido: string | null
          destino_id: string | null
          destino_nombre: string | null
          destino_tipo: string | null
          deuda_codigo: string | null
          deuda_id: string | null
          efecto_chopper: number | null
          fecha: string | null
          id: string | null
          motivo_merma: string | null
          movimiento_id: string | null
          nota: string | null
          order_id: string | null
          origen_id: string | null
          origen_nombre: string | null
          origen_tipo: string | null
          producto_id: string | null
          producto_nombre: string | null
          registrado_por: string | null
          registrado_por_email: string | null
          saldo_destino: number | null
          saldo_origen: number | null
          tipo: string | null
          unidad: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      stock_saldos: {
        Row: {
          producto_codigo: string | null
          producto_id: string | null
          producto_nombre: string | null
          responsable_id: string | null
          saldo: number | null
          ubicacion_activa: boolean | null
          ubicacion_id: string | null
          ubicacion_nombre: string | null
          ubicacion_tipo: string | null
          unidad: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      stock_sede: {
        Row: {
          buffer_soporte: number | null
          cobertura_semanas: number | null
          consumo_4_semanas: number | null
          consumo_semanal: number | null
          en_choppers: number | null
          estado_sede: string | null
          pedir_proveedor: number | null
          precio_venta: number | null
          producto_activo: boolean | null
          producto_codigo: string | null
          producto_id: string | null
          producto_nombre: string | null
          saldo_punto: number | null
          saldo_sede: number | null
          sede_maximo: number | null
          sede_minimo: number | null
          unidad: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      tardanzas_pedido: {
        Row: {
          actualizado_at: string | null
          actualizado_por_nombre: string | null
          adjunto_path: string | null
          chopper_codigo: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          codigo_pedido: string | null
          comercio: string | null
          detalle: string | null
          dia: string | null
          estado: string | null
          estimado: boolean | null
          etapa: string | null
          exceso: number | null
          justificacion_id: string | null
          maximo: number | null
          minutos: number | null
          motivo: string | null
          motivo_id: string | null
          orden: number | null
          pedido_id: string | null
          semana: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "justificaciones_motivo_id_fkey"
            columns: ["motivo_id"]
            isOneToOne: false
            referencedRelation: "motivos_demora"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
        ]
      }
      ultima_importacion_pedidos: {
        Row: {
          actualizados: number | null
          created_at: string | null
          id: string | null
          nuevos: number | null
          sin_chopper: number | null
          total: number | null
          usuario: string | null
          usuario_email: string | null
          usuario_nombre: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      uniformes_stock: {
        Row: {
          ajustes: number | null
          disponible: number | null
          entregado: number | null
          estado_stock: string | null
          ingresado: number | null
          minimo: number | null
          orden: number | null
          prenda: string | null
          talla: string | null
          ultimo_movimiento: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      zonas_reportadas: {
        Row: {
          chopper_codigo: string | null
          chopper_id: string | null
          chopper_nombre: string | null
          ciudad: string | null
          comentario: string | null
          detalle: string | null
          encuesta: string | null
          encuesta_id: string | null
          flota: string | null
          id: string | null
          lat: number | null
          lng: number | null
          motivo: string | null
          radio_m: number | null
          respondido_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "zonas_respuestas_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zonas_respuestas_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "choppers_resumen"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zonas_respuestas_chopper_id_fkey"
            columns: ["chopper_id"]
            isOneToOne: false
            referencedRelation: "stock_choppers"
            referencedColumns: ["chopper_id"]
          },
          {
            foreignKeyName: "zonas_respuestas_encuesta_id_fkey"
            columns: ["encuesta_id"]
            isOneToOne: false
            referencedRelation: "zonas_encuestas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      buscar_operacion: {
        Args: { _texto: string }
        Returns: { tipo: string; id: string; titulo: string; detalle: string | null }[]
      }
      resumen_ultima_carga: {
        Args: Record<PropertyKey, never>
        Returns: { dia: string; pedidos: number; fill_rate: number | null }[]
      }
      reiniciar_abonos: {
        Args: { deuda: string; motivo: string; cantidad: number; cubierto: number }
        Returns: undefined
      }
      abrir_casos_calificacion: {
        Args: { _desde?: string; _pedidos: string[] }
        Returns: number
      }
      asistencia_chopper: {
        Args: { _chopper: string; _desde: string; _hasta: string }
        Returns: {
          asistencia_id: string
          compensa_fecha: string
          compensada_por: string
          estado: string
          fecha: string
          hora_fin: string
          hora_inicio: string
          nota: string
          pedidos: number
          turno: string
        }[]
      }
      asistencia_fijos: {
        Args: { _desde: string; _hasta: string }
        Returns: {
          chopper_id: string
          codigo: string
          compensaciones: number
          estado: string
          faltas: number
          flota: string
          justificadas: number
          nombre: string
          pendientes_total: number
          programados: number
          trabajados: number
        }[]
      }
      cancelacion_sin_fondos: { Args: { _motivo: string }; Returns: boolean }
      candidatos_reconocimiento: {
        Args: { _mes: string }
        Returns: {
          chopper_id: string
          codigo: string
          cumple: boolean
          flota: string
          fuera_turno: number
          fuera_turno_a_tiempo: number
          incidencias: number
          minimo: number
          nombre: string
          pedidos: number
          tardanzas_sin_justificar: number
        }[]
      }
      cargo_en_texto: { Args: { _t: string }; Returns: number }
      chopper_score_nivel: { Args: { _score: number }; Returns: string }
      clasificar_comentario: { Args: { _texto: string }; Returns: string[] }
      clave_comercio: { Args: { _t: string }; Returns: string }
      clave_producto: {
        Args: { _nombre: string; _sku: string }
        Returns: string
      }
      cliente_por_token_encuesta: {
        Args: { _token: string }
        Returns: {
          contactado_at: string | null
          contactos: number
          created_at: string
          datos: NonNullable<Json>
          email: string | null
          id: string
          id_externo: string | null
          nombre: string
          origen: string
          pedidos: number | null
          registrado_at: string | null
          telefono: string | null
          token_encuesta: string
          ultima_compra_at: string | null
          updated_at: string
          zona: string | null
        }
        SetofOptions: {
          from: "*"
          to: "clientes_investigacion"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      compartir_reunion: { Args: { _semana: string }; Returns: Json }
      confirmar_deuda_merma: {
        Args: { _movimiento_id: string; _numero_cuotas?: number }
        Returns: string
      }
      consumo_chopper: {
        Args: { _chopper: string; _producto: string }
        Returns: number
      }
      corregir_chopper_pedido: {
        Args: { _chopper_id: string; _order_id: string }
        Returns: undefined
      }
      crear_choppers_por_completar: {
        Args: { _choppers: Json }
        Returns: number
      }
      crear_encuesta_zonas: {
        Args: { _dias?: number; _pregunta: string; _titulo: string }
        Returns: Json
      }
      crear_justificaciones_pendientes: {
        Args: { _pedidos?: string[] }
        Returns: number
      }
      cron_token_valido: { Args: { _token: string }; Returns: boolean }
      demanda_por_hora: {
        Args: { _semana: string }
        Returns: {
          dia: number
          hora: number
          promedio: number
          zona: string
        }[]
      }
      dia_pedido: {
        Args: { _creado_at: string; _created_at: string }
        Returns: string
      }
      eliminar_etapa_reclutamiento: {
        Args: { _id: string; _mover_a: string }
        Returns: number
      }
      encuesta_zonas_por_token: {
        Args: { _token: string }
        Returns: {
          activa: boolean
          creado_por: string | null
          created_at: string
          id: string
          pregunta: string
          titulo: string
          token_hash: string
          vence_at: string
        }
        SetofOptions: {
          from: "*"
          to: "zonas_encuestas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      ensure_profile: { Args: { _nombre?: string }; Returns: undefined }
      entregar_camisa_chopper: {
        Args: {
          _chopper_id: string
          _monto: number
          _numero_cuotas?: number
          _talla: string
        }
        Returns: string
      }
      entregar_kit_chopper: {
        Args: {
          _chopper_id: string
          _id: string
          _monto?: number
          _nota?: string
          _numero_cuotas?: number
          _talla_camisa: string
          _talla_chaqueta?: string
        }
        Returns: string
      }
      es_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      estado_no_completado: { Args: { _estado: string }; Returns: boolean }
      estado_producto: {
        Args: { _estado: string; _pedida: number; _surtida: number }
        Returns: string
      }
      etapa_desde_texto: { Args: { _t: string }; Returns: string }
      etapas_sobre_maximo: {
        Args: {
          _caja: number
          _dia: string
          _entrega: number
          _entrega_maxima: number
          _llegada: number
          _productos: number
          _seleccion: number
        }
        Returns: {
          etapa: string
          maximo: number
          minutos: number
          orden: number
        }[]
      }
      faltantes_por_avisar: {
        Args: { _codigos: string[] }
        Returns: {
          chopper_nombre: string
          codigo_pedido: string
          comercio: string
          creado_at: string
          faltantes: Json
          fill_rate_mes: number
          fill_rate_mes_anterior: number
          mes: string
          pedido_id: string
          productos_pedidos: number
          productos_surtidos: number
          reemplazos: Json
        }[]
      }
      fecha_hora_o_nula: { Args: { _t: string }; Returns: string }
      fecha_o_nula: { Args: { _t: string }; Returns: string }
      metricas_fill_choppers: {
        Args: { _mes: string; _zona?: string }
        Returns: {
          chopper_id: string
          codigo: string
          nombre: string
          pedidos: number
          fill_rate: number
          productos_pedidos: number | null
          productos_surtidos: number | null
          pedidos_anterior: number
          fill_rate_anterior: number | null
        }[]
      }
      fill_rate_comercios: {
        Args: { _desde: string; _desde_anterior?: string; _hasta: string }
        Returns: {
          comercio: string
          comercio_id: string
          fill_rate: number
          fill_rate_anterior: number
          no_encontrados: number
          pedidos: number
          pedidos_anterior: number
          pedidos_con_faltantes: number
          productos_pedidos: number
          productos_surtidos: number
          zona: string
        }[]
      }
      fill_rate_faltantes: {
        Args: { _comercio?: string; _desde: string; _hasta: string }
        Returns: {
          comercio: string
          en_alerta: boolean
          pedidos: number
          producto: string
          producto_clave: string
          sku: string
          ultima: string
        }[]
      }
      fill_rate_minimo: { Args: Record<PropertyKey, never>; Returns: number }
      fill_rate_pedidos: {
        Args: { _comercio: string; _desde: string; _hasta: string }
        Returns: {
          codigo_pedido: string
          creado_at: string
          faltantes: Json
          fill_rate: number
          productos_pedidos: number
          productos_surtidos: number
          reemplazos: Json
        }[]
      }
      fill_rate_tendencia: {
        Args: { _comercio?: string; _desde: string; _hasta: string }
        Returns: {
          fill_rate: number
          pedidos: number
          semana: string
        }[]
      }
      fuera_de_turno: {
        Args: { _chopper: string; _t: string }
        Returns: boolean
      }
      generar_cuotas_deuda: { Args: { _debt_id: string }; Returns: number }
      guardar_justificacion: {
        Args: {
          _adjunto_path?: string
          _detalle?: string
          _estado: string
          _etapa: string
          _motivo_id?: string
          _pedido_id: string
        }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      importar_clientes: {
        Args: { _filas: Json; _origen: string }
        Returns: Json
      }
      importar_fichas_comercios: {
        Args: { _fichas: Json; _sobrescribir?: boolean }
        Returns: Json
      }
      importar_pedidos_json: { Args: { _pedidos: Json }; Returns: Json }
      importar_pedidos_json_base: { Args: { _pedidos: Json }; Returns: Json }
      importar_pedidos_json_sin_productos: {
        Args: { _pedidos: Json }
        Returns: Json
      }
      is_active_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      justificacion_exigida: { Args: { _dia: string }; Returns: boolean }
      justificar_colas: { Args: { _pedidos?: string[] }; Returns: number }
      leer_encuesta_cliente: { Args: { _token: string }; Returns: Json }
      leer_encuesta_zonas: { Args: { _token: string }; Returns: Json }
      leer_reunion_compartida: { Args: { _token: string }; Returns: Json }
      marcar_cliente_contactado: { Args: { _id: string }; Returns: undefined }
      marcar_etapa_inicial: { Args: { _id: string }; Returns: undefined }
      mes_caracas: { Args: { _t: string }; Returns: string }
      metricas_comercios: {
        Args: { _desde: string; _hasta: string }
        Returns: {
          caja: number
          calificados: number
          cancelados: number
          comercio: string
          comercio_id: string
          con_fill_rate: number
          entregados: number
          fill_rate: number
          justificadas_cola: number
          justificadas_stock: number
          llegada: number
          min_por_producto: number
          pedidos: number
          productos_eliminados: number
          productos_pedidos: number
          productos_surtidos: number
          reemplazos_aceptados: number
          reemplazos_ofrecidos: number
          reemplazos_rechazados: number
          seleccion: number
          tardanzas: number
          zona: string
        }[]
      }
      nombre_ubicacion: { Args: { _ubicacion: string }; Returns: string }
      normalizar_telefono_ve: { Args: { _t: string }; Returns: string }
      normalizar_texto: { Args: { _t: string }; Returns: string }
      normalizar_texto_etapa: { Args: { _t: string }; Returns: string }
      numero_o_nulo: { Args: { _t: string }; Returns: number }
      palabras_en: {
        Args: { _palabras: string[]; _texto: string }
        Returns: string[]
      }
      pedido_cancelado: {
        Args: { _cancelado: boolean; _estado: string }
        Returns: boolean
      }
      productos_en_importacion: {
        Args: { _pedidos: Json }
        Returns: {
          pedido_id: string
          productos: Json
        }[]
      }
      puede_ver_fill_rate: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      recalcular_lotes: { Args: { _claves?: string[] }; Returns: number }
      recibir_postulacion_basica: { Args: { _datos: Json }; Returns: undefined }
      registrar_conteo_stock: {
        Args: {
          _contado: number
          _foto_path?: string
          _motivo?: string
          _nota?: string
          _producto_id: string
          _ubicacion_id: string
        }
        Returns: string
      }
      registrar_error_sincronizacion: {
        Args: { _mensaje: string }
        Returns: undefined
      }
      registrar_movimiento_stock: {
        Args: {
          _cantidad: number
          _destino_id?: string
          _motivo_merma?: string
          _nota?: string
          _origen_id?: string
          _producto_id: string
          _tipo: string
        }
        Returns: string
      }
      responder_encuesta_cliente: {
        Args: {
          _comentario: string
          _faltantes: string[]
          _intencion: number
          _motivo: string
          _token: string
        }
        Returns: Json
      }
      responder_encuesta_zonas: {
        Args: {
          _cedula: string
          _comentario: string
          _token: string
          _zonas: Json
        }
        Returns: Json
      }
      reunion_semanal: { Args: { _semana: string }; Returns: Json }
      reunion_semanal_base: { Args: { _semana: string }; Returns: Json }
      revisar_conteo_stock: {
        Args: { _conteo_id: string; _nota: string }
        Returns: undefined
      }
      revisar_justificaciones_lotes: {
        Args: { _claves: string[] }
        Returns: number
      }
      saldo_stock: {
        Args: { _producto: string; _ubicacion: string }
        Returns: number
      }
      semana_caracas: { Args: { _t: string }; Returns: string }
      simular_importacion_clientes: {
        Args: { _filas: Json; _origen: string }
        Returns: Json
      }
      simular_importacion_fichas: {
        Args: { _fichas: Json; _sobrescribir?: boolean }
        Returns: Json
      }
      simular_importacion_pedidos: { Args: { _pedidos: Json }; Returns: Json }
      sincronizar_candidatos: {
        Args: { _claves?: string[]; _filas: Json; _ultima_fecha?: string }
        Returns: Json
      }
      stage_minutes: { Args: { a: string; b: string }; Returns: number }
      sugerir_consecuencia: {
        Args: {
          _chopper: string
          _excluir?: string
          _fecha?: string
          _reporto?: boolean
          _tipo: string
        }
        Returns: Json
      }
      suspension_en_texto: { Args: { _t: string }; Returns: boolean }
      telefono_whatsapp: { Args: { _t: string }; Returns: string }
      turno_en_fecha: {
        Args: {
          _chopper: string
          _fecha: string
          _rot_cada: number
          _rot_desde: string
          _rot_turno: string
          _semanal: string[]
        }
        Returns: string
      }
      turno_programado: {
        Args: { _chopper: string; _fecha: string }
        Returns: string
      }
      turno_uso: { Args: { _codigo: string }; Returns: number }
      turnos_en_fechas: {
        Args: { _fechas: string[] }
        Returns: {
          chopper_id: string
          fecha: string
          turno: string
        }[]
      }
      vincular_pedidos_sin_chopper: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      zona_pedido: {
        Args: { _comercio_zona: string; _flota: string }
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "soporte" | "fill_rate"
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
      app_role: ["admin", "soporte", "fill_rate"],
    },
  },
} as const
