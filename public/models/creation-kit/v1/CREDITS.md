# Wildz creation kit v1

[Poly Haven](https://polyhaven.com) publishes the source art under [CC0 1.0](https://polyhaven.com/license). The manifest records the exact source mesh, artist, asset page, hashes, and size of each bundled derivative.

The GLBs contain static visual geometry and embedded reduced-resolution color textures. Their geometry is fitted to the existing Wildz builds and equipment at render time. The files carry no gameplay behavior or save data.

To rebuild, unpack the Poly Haven 1K glTF variants into `SOURCE_DIR/<asset-id>/` and run `blender --background --python scripts/build-creation-models.py -- SOURCE_DIR OUTPUT_DIR`.
