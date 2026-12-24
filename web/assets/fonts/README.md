# Fonts

All embedded locally: the app must render correctly offline and must not call a CDN.

| Family | Files | Licence | Used for |
| --- | --- | --- | --- |
| Milan Display Black | `milan-display-black.woff2` (from `milan-display-black.ttf`) | Commercial (Omar Hassan Type). Not open source - a licence covering embedding in a web/app is required before public release. | Arabic headings, card titles, navigation labels, scores and numbers |
| Almarai | `almarai-{400,700,800}-{arabic,latin}.woff2` | SIL OFL 1.1 (`OFL-Almarai.txt`) | Arabic body text, small labels, helper text |
| IBM Plex Sans Arabic | `plex-*.woff2` | SIL OFL 1.1 (`OFL-IBMPlex.txt`) | English interface, fallback |
| Noto Sans Arabic | `noto-sans-arabic-400.ttf` | SIL OFL 1.1 (`OFL-NotoSansArabic.txt`) | Fallback |

The `.ttf`/`.otf` originals are kept next to the `.woff2` files so a future build can regenerate them.
