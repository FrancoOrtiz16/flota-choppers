import { z } from "zod";

const hoyCaracas = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Caracas" }));

export const postulacionSchema = z.object({
  nombre: z.string().trim().min(2, "Escribe el nombre completo").max(120),
  telefono: z.string().trim().transform((s) => s.replace(/[\s()+-]/g, "").replace(/^58/, "0"))
    .pipe(z.string().regex(/^0(412|414|416|422|424|426)\d{7}$/, "Escribe un celular venezolano: 0412, 0414, 0416, 0422, 0424 o 0426")),
  cedula: z.string().trim().transform((s) => s.replace(/[\s.-]/g, "").toUpperCase())
    .pipe(z.string().regex(/^[VE]?\d{5,10}$/, "Escribe una cédula válida")),
  fecha_nacimiento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Indica la fecha de nacimiento").refine((v) => {
    const d = new Date(`${v}T00:00:00`); const lim = hoyCaracas(); lim.setFullYear(lim.getFullYear() - 18);
    return d >= new Date("1940-01-01T00:00:00") && d <= lim;
  }, "Debes ser mayor de 18 años"),
  correo: z.string().trim().email("Escribe un correo válido").max(255),
  zona: z.enum(["Caracas", "Guarenas-Guatire", "Otra zona"], { errorMap: () => ({ message: "Selecciona la zona" }) }),
  vehiculo: z.enum(["Moto", "Carro", "Ambos"], { errorMap: () => ({ message: "Selecciona el vehículo" }) }),
  vehiculo_marca: z.string().trim().min(2, "Escribe la marca del vehículo").max(60),
  vehiculo_modelo: z.string().trim().min(1, "Escribe el modelo del vehículo").max(60),
  direccion: z.string().trim().min(3, "Escribe el sector o dirección").max(300),
});
export type Postulacion = z.infer<typeof postulacionSchema>;
export type PostulacionBorrador = { [K in keyof Postulacion]: string };
export const postulacionVacia: PostulacionBorrador = { nombre: "", telefono: "", cedula: "", fecha_nacimiento: "", correo: "", zona: "", vehiculo: "", vehiculo_marca: "", vehiculo_modelo: "", direccion: "" };
export const candidatoVisible = (c: { origen: string; en_excel: boolean }, verFuera: boolean) => verFuera || c.origen !== "excel" || c.en_excel;
