# Math4AI: planificador independiente

Esta carpeta contiene únicamente el optimizador público y sus datos iniciales.
Se abre desde `index.html`, sin Python, Quarto, servidor de cálculo ni dependencias externas.
GitHub Pages puede servirla directamente como `/math4ai-planner/`.
No necesita cambios en la portada, la navegación ni la configuración de la web.

## Escenarios personales

Los cambios y las propuestas vigentes se guardan automáticamente en el navegador,
con una clave propia de esta ruta. No se envían a ningún servicio ni se comparten
con otros visitantes. En navegación privada o con almacenamiento bloqueado el
navegador puede impedir o eliminar la persistencia; la interfaz informa si falla.
Exportar/importar JSON permite mantener versiones y moverlas entre dispositivos.
También se pueden importar los JSON de propuestas de la versión anterior.
Los borradores incompletos se recuperan sin lanzar automáticamente una búsqueda.
Los horarios recuperados se validan y sus métricas se recalculan; no se confía en
los indicadores de validación incluidos en un archivo importado.
Si cambian los datos de origen o la versión del motor, se recuperan las cantidades
y afinidades y se solicita generar propuestas de nuevo.
Restablecer datos iniciales reemplaza sólo el escenario de esta herramienta.

## Publicación y mantenimiento

Publicar esta carpeta mediante el flujo habitual del repositorio de la web.
Dirección prevista: https://tamarafa.github.io/math4ai-planner/
La dirección es pública aunque no figure en la navegación. La etiqueta `noindex`
pide a buscadores que no la indexen; no es un mecanismo de autenticación.

La fuente de desarrollo está en `Math4AI/scripts/scheduling/`.
Desde la raíz de Math4AI, regenerar con:

```sh
python3 scripts/scheduling/build_web.py --output /ruta/a/la/web/math4ai-planner
```

El empaquetador copia únicamente seis archivos de ejecución y este README.
No incluye el Excel, actas, notas de organización, pruebas ni resultados privados.
Sólo sustituye los archivos que administra dentro de la carpeta de destino.
