# Quick Search Tag Boolean (Zotero 10)

Complemento ligero para **Zotero 10** que añade sintaxis booleana de etiquetas estilo Obsidian (`#etiqueta` y `-#etiqueta`) directamente en la barra de búsqueda rápida (`#zotero-tb-search`), utilizando el motor nativo de búsqueda y filtrado de Zotero 10 (`Zotero.SearchQuery` + `itemsView.setFilter('advanced-search', ...)`).

## ¿Qué hace?

Tus etiquetas en Zotero se mantienen limpias (sin el símbolo `#`). El prefijo `#` o `-#` en la barra de búsqueda rápida actúa únicamente como operador para filtrar etiquetas de forma exacta:

| Qué escribes en la barra rápida | Qué busca exactamente |
| --- | --- |
| `#Audio` | Ítems que tengan la etiqueta exacta `Audio`. |
| `-#fullText` | Excluye ítems que tengan la etiqueta `fullText` (incluso si tienen otras etiquetas). |
| `#"mi etiqueta"` / `-#"mi etiqueta"` | Etiquetas con espacios (también admite comillas simples `#'mi etiqueta'`). |
| `simulacion #Audio -#fullText` | Combina inclusión/exclusión exacta de etiquetas con búsqueda de texto libre (`simulacion`) restringida a **Título, Creador y Año** (`quicksearch-titleCreatorYear`), evitando falsos positivos contra otras etiquetas. |
| `by:smith #Audio -#fullText` | Compatible con la sintaxis nativa de consultas de Zotero 10 (`by:`, `year:`, etc.). |
| `simulacion` (sin `#`) | El plugin no interviene; Zotero 10 ejecuta su búsqueda nativa normal. |

## Compatibilidad con Zotero 10

- Diseñado específicamente para **Zotero 10** (`strict_min_version: "10.0"`, `strict_max_version: "10.*"`).
- Se integra con `Zotero.SearchQuery`, por lo que funciona de forma nativa con selección múltiple de colecciones, bibliotecas de grupo, búsquedas guardadas y la vista principal de ítems.
- **Solo lectura** sobre tu biblioteca: no modifica la base de datos (`zotero.sqlite`), etiquetas ni adjuntos.

## Instalación en Zotero 10 (Windows)

1. Descarga `zotero-tag-boolean-search.xpi` desde la sección [Releases](../../releases) (o genéralo con `.\build.ps1`).
2. En Zotero 10, abre **Herramientas → Complementos** (*Tools → Add-ons*).
3. Si instalas un `.xpi` de desarrollo sin firma, abre **Configuración → Avanzadas → Editor de configuración**, busca `xpinstall.signatures.required` y cámbialo a `false`.
4. En **Complementos**, haz clic en el ícono del engranaje (`⚙`) → **Instalar complemento desde archivo...** y selecciona `zotero-tag-boolean-search.xpi`.

## Empaquetado desde el código fuente

En Windows (PowerShell):

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

Esto genera el archivo `zotero-tag-boolean-search.xpi` en la raíz del proyecto listo para instalar en Zotero 10.
