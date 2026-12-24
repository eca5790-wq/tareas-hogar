# 10_Convenciones

## Código

-   Variables: camelCase
-   Componentes React: PascalCase
-   Constantes: UPPER_CASE

## Idioma

-   Código: inglés.
-   Interfaz: español.

## Iconos

Material Symbols.

## Fechas

dd/MM/yyyy

## Hora

24 horas.

## Colores

Gestionados mediante variables del tema.

## Actualizaciones de la web

- Cambia `tareas-hogar-release` en `index.html` al publicar cambios de CSS o JavaScript.
- Mantén la lista `modules` de `index.html` al añadir o quitar módulos que usa la app. El mapa versiona tanto el módulo inicial como sus importaciones para evitar mezclar copias de la caché del navegador.
- «Ajustes → Aplicación → Restablecer caché» pide el HTML y los archivos de la interfaz con URLs nuevas. No borra el almacenamiento local ni cambia el manifiesto o el acceso instalado. Si GitHub Pages todavía no muestra la última publicación, vuelve a intentarlo cuando termine de propagarse.
