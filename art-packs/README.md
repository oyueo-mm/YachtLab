# art-packs

Art packs for the admin art lab (`꾸미기 미리보기` → 아트 팩 연구실), one folder per pack:

    art-packs/<theme>/<pack>/manifest.json
    art-packs/<theme>/<pack>/base.png, depth.png, ...
    art-packs/<theme>/runs.json                (written by the art pipeline: history, scores, cost)

No art is committed until it exists as a pipeline **candidate** or the OWNER has chosen it. Pipeline candidates (`<run>-<direction><n>`, at most 8 MB each and 40 MB per theme)
may be committed here for the lab only (D-1330); `scripts/art/cli.ts adopt` removes the others once the OWNER has chosen. Nothing here is wired to a game board.
Format, naming and limits: `docs/art/ART-PACK-SPEC.md`. Pipeline: `docs/art/ART-PIPELINE-1.md`.
Files here are bundled with the lab build only; nothing in a game screen reads them.
