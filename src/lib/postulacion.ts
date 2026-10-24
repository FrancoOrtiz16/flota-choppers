import { z } from "zod";

export const postulacionSchema = z.object({
  nombre: z.string().trim().min(2, "Escribe el nombre completo").max(120),
  telefono: z.string().trim().transform((s) => s.replace(/[\s()+-]/g, "").replace(/^58/, "0"))
    .pipe(z.string().regex(/^0(412|414|416|422|424|426)\d{7}$/, "Escribe un celular venezolano: 0412, 0414, 0416, 0422, 0424 o 0426")),
  cedula: z.string().trim().max(12).regex(/^(?:[VEve]?\d{5,10})?$/, "Escribe una cédula válida o déjala vacía"),
  correo: z.union([z.string().trim().email("Escribe un correo válido").max(255), z.literal("")]),
  zona: z.enum(["", "Caracas", "Guarenas-Guatire", "Otra zona"]),
  vehiculo: z.enum(["", "Moto", "Carro", "Ambos", "Sin vehículo"]),
  direccion: z.string().trim().max(300),
});
export type Postulacion = z.infer<typeof postulacionSchema>;
export const postulacionVacia: Postulacion = { nombre: "", telefono: "", cedula: "", correo: "", zona: "", vehiculo: "", direccion: "" };
export const candidatoVisible = (c: { origen: string; en_excel: boolean }, verFuera: boolean) => verFuera || c.origen !== "excel" || c.en_excel;