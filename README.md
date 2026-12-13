# Quick Search Tag Boolean (Zotero 10)

Complemento ligero para **Zotero 10** que añade exclusión booleana de etiquetas directamente desde el **Selector de Etiquetas** (el panel inferior izquierdo debajo de tus bibliotecas y colecciones).

## ¿Qué hace?

1. Haz **clic derecho** sobre cualquier etiqueta en el panel izquierdo de etiquetas (`#zotero-tag-selector`).
2. Selecciona **`no tag`** en el menú contextual.
3. La etiqueta se marcará en **rojo** y la lista central mostrará todos los ítems de la vista actual (respetando la colección seleccionada, búsqueda rápida, búsqueda avanzada u otras etiquetas activas) **que NO contengan esa etiqueta**.
4. Puedes excluir varias etiquetas a la vez; para quitar la exclusión, haz **clic izquierdo** sobre la etiqueta en rojo, vuelve a desmarcar **`no tag`** con clic derecho, o usa **Deseleccionar todo**.

- **Solo lectura** sobre tu biblioteca: no modifica `zotero.sqlite`, tus etiquetas ni tus archivos adjuntos.
- Funciona en bibliotecas, colecciones, selección múltiple de colecciones, búsquedas guardadas y papelera.

## Instalación en Zotero 10 (Windows)

1. Descarga `zotero-tag-boolean-search.xpi` desde [Releases](../../releases) (o genéralo con `.\build.ps1`).
2. En Zotero 10, abre **Configuración → Avanzadas → Editor de configuración**, busca `xpinstall.signatures.required` y cámbialo a `false`.
3. Ve a **Herramientas → Complementos** → ícono de engranaje (`⚙`) → **Instalar complemento desde archivo...** y selecciona `zotero-tag-boolean-search.xpi`.

## Empaquetado desde el código fuente

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

Genera `zotero-tag-boolean-search.xpi` en la raíz del proyecto.
