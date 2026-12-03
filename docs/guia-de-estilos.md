# Guía de estilos de Alchimie

La portada es la referencia para el uso de fotografía, color y acciones. El Journal es la referencia para la jerarquía de los títulos y la lectura de textos largos. La web y el panel comparten la [hoja de marca](../shared/styles/brand.css) y las [fuentes locales](../shared/assets/fonts/editorial.css).

## Tipografía

| Uso | Familia | Variable CSS |
| --- | --- | --- |
| Títulos de página, sección y artículo | Bodoni Moda | `--font-display` |
| Artículos, avisos legales y notas personales de la fundadora | Libre Caslon Text | `--font-reading` |
| Descripciones breves, campos y datos del panel | Hanken Grotesk | `--font-body` |
| Navegación, botones y etiquetas | Jost | `--font-ui` |

Usa `--heading-page` para el título principal, `--heading-section` para las secciones y `--heading-reading` para los subtítulos dentro de un texto largo. El Journal y los avisos legales limitan la columna de lectura a 64 caracteres aproximados (`64ch`). La portada conserva su título rosa sobre la fotografía y el panel reserva más espacio para los campos y las listas.

## Color, márgenes y controles

| Función | Variable | Color |
| --- | --- | --- |
| Fondo de página y de campos | `--paper`, `--surface` | `#f5f7f7`, `#fbfdfd` |
| Texto principal y texto sobre fondo oscuro | `--ink`, `--on-ink` | `#342a2b`, `#f5f7f7` |
| Acento y enlaces | `--accent`, `--link` | `#854c57`, `#75414b` |
| Texto secundario, separadores y bordes de campos | `--muted`, `--line`, `--field-border` | `#68585b`, `#d6cece`, `#87777a` |

- Alinea la cabecera y el contenido con `--gutter`. Deja que la navegación y los botones ocupen otra línea cuando el texto lo necesite.
- Aplica `.brand-button` a la acción principal y añade `.brand-button--secondary` a una alternativa. En fotografías y superficies oscuras, añade `.brand-button--inverse`. La altura mínima de estos controles es de 44 px.
- Usa `.brand-field` para entradas de texto en formularios públicos y `.brand-link` para enlaces en el contenido. Mantén visibles las etiquetas de los campos al escribir, el subrayado de los enlaces dentro del texto y el foco al navegar con teclado.
- El pie público usa fondo tinta y tres enlaces legales en el idioma activo. El contraste debe mantenerse al pasar el cursor y al enfocar un enlace.

## Comprobación

Compila ambos sitios y sigue la [verificación local](../AGENTS.md#verificación-local). Revisa la portada antes y después de que cargue su contenido interactivo. Compara los títulos y botones de Offers, libro, catálogo y panel con la portada, y la columna de avisos legales con un artículo del Journal. A 320 px y en escritorio, cambia entre EN e IT, abre un formulario y salta desde el pie a una sección legal. El encabezado de la sección debe quedar visible bajo la cabecera fija.
