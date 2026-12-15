# Guías y fichas de los talleres

La pizarra y los PDF comparten las preguntas y las soluciones. Si cambia una clase, regenera los cuatro archivos y revisa la maquetación antes de publicarlos.

## Exportación opcional

Usa Node 22 o posterior y Python 3 con ReportLab y PyMuPDF. Las fuentes Liberation Sans y Liberation Mono se buscan en `/usr/share/fonts/truetype/liberation*` o en el directorio de ejecución. Estas herramientas se usan solo para preparar el material impreso.

Desde la raíz del proyecto, elige un directorio de salida temporal.

```sh
python3 docs/print/materiales.py /tmp/live-blocks-aula
```

El programa genera las versiones en español e inglés. Verifica la presencia de los guiones, las 132 prácticas por idioma, las preguntas abiertas y sus soluciones. Comprueba los márgenes y los enlaces a la práctica individual. Los QR apuntan al dominio público y abren el taller en simulación.

| Documento | Páginas | Contenido |
| --- | --- | --- |
| Fichas del grupo | 1–12 | Once actividades por taller. La primera columna indica para qué duración se usan. |
| Fichas del grupo | 13–18 | Dos casos por página con espacio para responder. |
| Guía docente | 1–13 | Índice, objetivos, guion, QR y fuentes. |
| Guía docente | 14–25 | Prácticas con soluciones y preguntas de seguimiento. |
| Guía docente | 26–31 | Casos abiertos y respuestas orientativas. |
| Guía docente | 32 | Observación anónima de una sesión piloto de 15 minutos. |

Revisa el resultado a tamaño A4 y prueba los QR. Copia los archivos `fichas-es.pdf`, `fichas-en.pdf`, `talleres-es.pdf` y `talleres-en.pdf` a la raíz del proyecto cuando estén listos.
