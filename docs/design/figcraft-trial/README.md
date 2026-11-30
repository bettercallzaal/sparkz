# FigCraft trial

| Screen | Excalidraw | FigCraft |
|---|---|---|
| My Hearths | [Open source wireframe](../wireframes/my-hearths.excalidraw) | [![My Hearths FigCraft render](my-hearths-figcraft.png)](my-hearths-figcraft.png) |
| My Sparkz | [Open source wireframe](../wireframes/my-sparkz.excalidraw) | [![My Sparkz FigCraft render](my-sparkz-figcraft.png)](my-sparkz-figcraft.png) |

The Excalidraw cells link to the source files because this environment had no local Excalidraw renderer installed. No renderer or dependency was installed. The Hearths `.figcraft` document contains both the main list and the Yours empty state on separate pages; its PNG shows the main list. Both FigCraft PNGs are 390 × 844.

## What FigCraft could do

- Create editable, layered mobile frames with Sparkz dark colors, text, filter chips, sort controls, grouped cards, status pills and actions.
- Save native `.figcraft` documents and export PNGs through its MCP API without using a generative AI feature or paid credits.
- Keep the Hearths empty state as a second page in its native document.

## What it couldn't do

- No Excalidraw PNG export was available from the installed local tools, so the source `.excalidraw` files are linked instead.
- The first save and PNG export attempts failed because `docs/design/figcraft-trial/` did not exist. FigCraft returned `No such file or directory (os error 2)`. After creating the directory, both saves and exports succeeded.
- An attempt to call `list_commands` through `run_command` failed with `unknown command \`list_commands\``. The dedicated FigCraft `list_commands` MCP tool worked.
