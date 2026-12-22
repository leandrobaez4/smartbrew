# API de SmartBrew Flow (v1)

La API permite conectar un espacio de Flow con aplicaciones propias, procesos de importación o herramientas de integración mediante consultas HTTPS.

## Crear y usar una clave

En el dashboard de [SmartBrew Flow](https://flow.smartbrew.tech/portal/instagram?view=integrations), ingresá a Integraciones con el rol de propietario o administrador del espacio. Elegí el nombre de la clave, su vigencia (7, 30 o 90 días) y los permisos necesarios para tu aplicación. Copiá la clave al crearla y guardala en la configuración privada de la herramienta. El servidor almacena su hash y un prefijo para identificarla.

Las claves permiten un máximo de 60 solicitudes por minuto y diez claves activas por conexión. Se invalidan al vencer, al revocarlas en el dashboard, al cambiar la autorización de Instagram o al perder el permiso administrativo del colaborador que las creó. Al desvincular la cuenta se eliminan sus claves. La renovación de rutina de un token de acceso de Instagram mantiene la generación de autorización.

## Consultar contactos

Permiso `CONTACTS`.

```bash
curl --fail-with-body \
  -H "Authorization: Bearer ${FLOW_API_KEY}" \
  'https://flow.smartbrew.tech/api/flow/v1/contacts?limit=50'
```

Ejemplo de respuesta:

```json
{
  "items": [
    {
      "id": "cma_example_contact",
      "displayName": "Ana",
      "tags": ["interesada"],
      "status": "OPEN",
      "automationPaused": false,
      "automationOptedOut": false,
      "lastInboundAt": "2026-11-13T14:00:00.000Z",
      "createdAt": "2026-11-13T13:58:00.000Z",
      "updatedAt": "2026-11-13T14:00:00.000Z",
      "fields": { "email": "ana@example.invalid", "producto": "Cafetera" }
    }
  ],
  "nextCursor": null
}
```

Los campos contienen los valores personalizados registrados en el CRM de la autorización vigente. `automationOptedOut` indica que el contacto solicitó dejar de recibir automatizaciones, de forma independiente de la pausa manual `automationPaused`. La API excluye las conversaciones, notas privadas, identificadores de Meta, credenciales y campos reservados. Configurá el permiso en una clave específica solo cuando tu aplicación necesite datos de contactos, y usá los datos para el propósito autorizado por el contacto.

## Consultar catálogo

Permiso `CATALOG`.

```bash
curl --fail-with-body \
  -H "Authorization: Bearer ${FLOW_API_KEY}" \
  'https://flow.smartbrew.tech/api/flow/v1/catalog?limit=50'
```

Cada elemento de `items` incluye `id`, `name`, `description`, `price`, `availability`, `url`, `createdAt` y `updatedAt`. `price` y `availability` pueden ser `null`.

En contactos y catálogo, `limit` admite de 1 a 100 (50 por defecto). Si `nextCursor` contiene un valor, pasalo en la siguiente consulta como `&cursor=VALOR`. Cuando es `null`, llegaste al final. El orden es estable por identificador de registro.

## Consultar métricas

Permiso `ANALYTICS`.

```bash
curl --fail-with-body \
  -H "Authorization: Bearer ${FLOW_API_KEY}" \
  'https://flow.smartbrew.tech/api/flow/v1/analytics?period=7'
```

`period` admite 7, 14 o 30 días (30 por defecto). La respuesta incluye `period`, `since`, `now`, `clickSince` (inicio de días UTC de seguimiento) y `metrics`. Las métricas agregadas incluyen `contacts`, `open`, `paused`, `emails`, `phones`, `events`, `accepted`, `failed`, `uncertain`, `runs`, `inbound`, `outbound`, `human` y `clicks`. El conteo de clics incluye solicitudes de redirección de vistas previas.

## Errores

| HTTP | Código | Acción |
|---|---|---|
| 400 | `invalid_pagination`, `invalid_period` | Corregir parámetros |
| 401 | `invalid_key` | Revisar vigencia, autorización y encabezado Bearer |
| 403 | `insufficient_scope` | Usar una clave con permiso para el recurso |
| 404 | `resource_not_found` | Revisar la ruta |
| 429 | `rate_limit` | Esperar los segundos indicados en `Retry-After` |
| 503 | `service_unavailable` | Reintentar con espera progresiva |

Las tres rutas admiten únicamente consultas de lectura `GET`. Para integrar una herramienta externa, configurá una petición HTTP hacia la ruta correspondiente con el encabezado de autorización y procesá los datos JSON recibidos.
