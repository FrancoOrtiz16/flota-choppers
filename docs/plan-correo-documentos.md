# Plan: enviar documentos por correo desde Documentos

Estado: **implementado** (09/10/2026). Falta conectar Gmail (soporte@choppiapp.com) en Lovable y probar el primer envío.
Se decidió que los mensajes guardados llevan copias (CC) y anexos fijos, opcionales.

## Lo decidido

- **Envío desde Gmail de Choppi:** `soporte@choppiapp.com`. El correo queda en "Enviados" de esa cuenta.
- **Solo Administración** puede enviar correos, crear mensajes guardados y ver el historial de envíos.
- **Mensajes guardados:** sí, con asunto y mensaje (admiten llaves como `{nombre}`).
- **Nada se envía solo:** siempre se abre el redactor y se revisa antes de pulsar **Enviar**.

## Pendiente de confirmar

- ¿Los mensajes guardados llevan también **copias (CC) fijas** y **anexos fijos**, o solo asunto y mensaje (y los adjuntos se eligen siempre a mano)? La propuesta es que sí los lleven.
- Si Lovable no tiene un conector de Gmail que permita enviar, usar la vía de Google Workspace (cuenta de servicio con delegación de dominio), que cuesta un poco más configurar.

## Redactor "Enviar correo" (parecido a Gmail)

Está en **Documentos**: un botón **Enviar correo** y otro junto a cada PDF del historial.

```
┌─ Nuevo correo ─────────────────────────────────────── ✕ ┐
│ De:      soporte@choppiapp.com                           │
│ Mensaje guardado: [Bienvenida chopper regular ▾]          │
│ Para:    [Franco Jesús ✕] [ franco@correo.com ✕ ] [+]     │
│ CC:      [rrhh@choppiapp.com ✕] [+]          CCO ▾        │
│ Asunto:  Bienvenido a Choppi, Franco                      │
│ ──────────────────────────────────────────────────────── │
│ Hola Franco,                                             │
│ te enviamos tu contrato y los anexos…                    │
│ ──────────────────────────────────────────────────────── │
│ Adjuntos (3 · 1,2 MB de 25 MB)                           │
│  📄 Contrato Franco Jesús.pdf                       ✕    │
│  📄 Anexo Normas de seguridad.pdf                   ✕    │
│  📎 Cedula escaneada.jpg                            ✕    │
│  [+ PDF generado] [+ Documento de solo descarga] [+ Subir]│
│                              [Cancelar]  [Enviar ➤]      │
└──────────────────────────────────────────────────────────┘
```

- **Para:** se elige un candidato o chopper y su correo se pone solo, o se escribe a mano. Admite varios destinatarios.
- **CC / CCO:** se escriben a mano (más los fijos del mensaje guardado, si se aprueba).
- **Mensaje guardado:** al elegirlo se llenan el asunto y el mensaje con los datos de la persona, y todo se puede editar antes de enviar.
- **Adjuntos:**
  - **PDF generado:** uno del historial.
  - **Documento de solo descarga:** los anexos de lectura en PDF.
  - **Subir:** cualquier archivo de la computadora.
  - Hay un límite de 25 MB en total y el redactor avisa si se pasa.

## Mensajes guardados

Administración los crea y edita en Documentos. Ejemplo:

```
Nombre:    Bienvenida chopper regular
Asunto:    Bienvenido a Choppi, {nombre}
Mensaje:   Hola {nombre}, te enviamos tu contrato y los anexos…
CC fijos:  rrhh@choppiapp.com            (pendiente de confirmar)
Anexos:    ☑ Anexo Normas de seguridad    (pendiente de confirmar)
           ☑ Anexo Uniforme
```

## Atajo desde "Generar PDF"

Después de generar un contrato aparece **Enviar por correo**. Abre el redactor con:
- el contrato recién generado ya adjunto;
- el correo de la persona en "Para".

Al elegir un mensaje guardado se añaden su asunto, su mensaje, sus copias y sus anexos. Luego se revisa y se envía.

## Historial "Correos enviados"

Debajo de los PDF generados, con fecha, quién lo envió, para quién, el asunto y los adjuntos.

## Lo técnico

- **Gmail:** se conecta en Lovable, como Google Calendar. Hay que confirmar que el conector permite enviar.
- **Envío:** lo hace el servidor (server function con la sesión del usuario). Arma el correo con los adjuntos y lo manda por la API de Gmail.
- **Archivos subidos a mano:** se guardan en el bucket privado `documentos` para que quede constancia de lo enviado.
- **Migración:**
  - una tabla de mensajes guardados: nombre, asunto, mensaje, CC fijos y anexos fijos;
  - una tabla de envíos: para, CC, CCO, asunto, mensaje, adjuntos, enviado por, fecha, id de Gmail y error si falló;
  - RLS para que solo admin (`has_role(auth.uid(),'admin')`) pueda leer y escribir, y auditoría como en el resto.
- **Límites de Gmail:** 25 MB de adjuntos por correo y unos 2.000 envíos al día con Workspace.
