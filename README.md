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

## Empaquetado y publicación de nuevas versiones (Check for Updates)

Este repositorio incluye [update.json](update.json) en `main`, al que apunta `update_url` en `manifest.json` para que Zotero detecte nuevas releases desde **Herramientas → Complementos → `⚙` → Buscar actualizaciones**.

Para publicar una nueva versión:

1. Sube el número de `"version"` en `manifest.json` (por ejemplo, `"1.2.0"`).
2. Ejecuta el script de empaquetado, que genera `zotero-tag-boolean-search.xpi` y actualiza automáticamente `update.json` con la nueva versión, enlace de descarga y `sha256`:

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

3. Haz commit, push a `main` y crea la release `v<version>` en GitHub adjuntando `zotero-tag-boolean-search.xpi`:

```powershell
git add manifest.json bootstrap.js update.json README.md
git commit -m "chore: release v1.2.0"
git push origin main
gh release create v1.2.0 .\zotero-tag-boolean-search.xpi --title "v1.2.0" --notes "Descripción de cambios"
```
