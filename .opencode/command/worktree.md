---
description: Crea un git worktree en .worktrees/ con el nombre dado.
agent: build
---

Toma `$ARGUMENTS` como el nombre del worktree.

Si el nombre contiene espacios en blanco, sustituye éstos por guiones.

Convierte el nombre a minúsculas, sin caracteres especiales (salvo el guión)

Ejecuta **únicamente** este comando y nada más:

`git worktree add .worktrees/$ARGUMENTS`

No hagas commits, pushes, ni cambios en archivos. 

No expliques ni agregues pasos adicionales.
