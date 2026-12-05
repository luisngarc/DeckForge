<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cover-dark.jpg">
  <img src="docs/assets/cover-light.jpg" alt="DeckForge study desk showing a daily review and deck library" width="100%">
</picture>

# DeckForge

[English](README.md) · [Ver la demostración](https://github.com/luisngarc/DeckForge/raw/refs/heads/main/docs/assets/deckforge-demo.webm) · [Guía completa en inglés](docs/GUIDE.md)

DeckForge reúne tus mazos de Anki y tus notas en Markdown en un escritorio de estudio que funciona sin cuenta. Las tarjetas, los archivos y el historial de repaso se guardan en una base SQLite de tu navegador.

## Prueba un repaso

Abre el mazo **System Design** y elige **Estudiar mazo**. Pulsa **Espacio** para revelar la respuesta y **1–4** para puntuar cuánto recuerdas. Verás cuándo volverá a aparecer la tarjeta. Con **Z** puedes deshacer la puntuación.

- **Trae tus tarjetas.** Previsualiza un archivo `.apkg` y decide si quieres importar también su programación.
- **Estudia un PDF.** Selecciona un pasaje y conviértelo en tarjeta. Durante el repaso puedes volver a la página original con el texto resaltado.
- **Llévate tu trabajo.** Exporta un archivo Markdown por mazo o una copia completa con el historial. Haz una copia antes de borrar los datos del navegador.
- **Genera tarjetas si lo necesitas.** La extracción del PDF se hace en el dispositivo. Solo el texto que envías para generar tarjetas llega al proveedor elegido.

## Instalar con Docker

```sh
git clone https://github.com/luisngarc/DeckForge.git
cd DeckForge
docker compose up --build -d
```

Abre [localhost:8080](http://localhost:8080). [Desplegar en tu cuenta de Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fluisngarc%2FDeckForge)

## Licencia

El código propio se distribuye bajo la GNU AGPL v3 o posterior. Si ofreces una versión modificada por red, facilita a sus usuarios el código fuente correspondiente. [Licencia](LICENSE) · [Permisos y avisos](NOTICE.md) · [Seguridad](SECURITY.md)
