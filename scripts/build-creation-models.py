"""Build Wildz's static CC0 visual kit from Poly Haven's unpacked 1K glTF files.

blender --background --python scripts/build-creation-models.py -- SOURCE_DIR OUTPUT_DIR
The game consumes the resulting GLBs. Blender is only used for asset preparation.
"""

import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix


# Source scene, exact mesh, author, maximum triangles, image edge, Z-up yaw.
ASSETS = {
    'stone-wall': ('modular_fort_01', 'modular_fort_01_wall_thin_straight_03', 'Rico Cilliers', 425, 320, 90),
    'timber-deck': ('modular_wooden_pier', 'modular_wooden_pier_planks', 'Rico Cilliers', 460, 320, 0),
    'timber-table': ('wooden_table_02', 'wooden_table_02', 'Serhii Khromov', 200, 320, 0),
    'wood-axe': ('wooden_axe_03', 'wooden_axe_03', 'Ulan Cabanilla', 560, 320, 90),
    'trail-rifle': ('bolt_action_rifle_7_62', 'bolt_action_rifle_7_62', 'Mateusz Sadek', 780, 320, 90),
}


def jpeg(image, edge, location):
    image = image.copy()
    image.scale(edge, edge)
    bpy.context.scene.render.image_settings.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 81
    image.filepath_raw = str(location)
    image.file_format = 'JPEG'
    image.save(quality=81)
    return bpy.data.images.load(str(location), check_existing=False)


def triangle_count(mesh):
    return sum(len(poly.vertices) - 2 for poly in mesh.polygons)


def prepare_materials(mesh, edge, destination):
    for old in list(mesh.materials):
        source = next(node.image for node in old.node_tree.nodes
                      if node.type == 'TEX_IMAGE' and node.image and 'diff' in node.image.name.lower())
        image = jpeg(source, edge, destination / f'{old.name}.jpg')
        material = bpy.data.materials.new(f'{old.name}-wildz')
        material.use_nodes = True
        shader = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
        shader.inputs['Roughness'].default_value = .82
        color = material.node_tree.nodes.new('ShaderNodeTexImage')
        color.image = image
        material.node_tree.links.new(color.outputs['Color'], shader.inputs['Base Color'])
        mesh.materials[list(mesh.materials).index(old)] = material


def prepare(name, recipe, originals, outputs):
    source, mesh_name, author, triangles, edge, yaw = recipe
    bpy.ops.wm.read_factory_settings(use_empty=True)
    input_path = originals / source / f'{source}.gltf'
    bpy.ops.import_scene.gltf(filepath=str(input_path), import_pack_images=False)
    obj = bpy.data.objects[mesh_name]
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    obj.data.transform(Matrix.Rotation(math.radians(yaw), 4, 'Z'))
    obj.matrix_world = Matrix.Identity(4)
    before = triangle_count(obj.data)
    if before > triangles:
        modifier = obj.modifiers.new('Mobile triangle limit', 'DECIMATE')
        modifier.ratio = triangles / before
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    bounds = list(zip(*(vertex.co for vertex in obj.data.vertices)))
    lower = [min(axis) for axis in bounds]
    span = [max(axis) - minimum for axis, minimum in zip(bounds, lower)]
    for vertex in obj.data.vertices:
        vertex.co = [(value - minimum) / extent - (0 if axis == 2 else .5)
                     for axis, (value, minimum, extent) in enumerate(zip(vertex.co, lower, span))]
    prepare_materials(obj.data, edge, originals / source)
    output = outputs / f'{name}.glb'
    bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', use_selection=True,
                             export_animations=False, export_image_format='JPEG', export_image_quality=81)
    data = output.read_bytes()
    return dict(file=output.name, bytes=len(data), sha256=hashlib.sha256(data).hexdigest(),
                source=f'https://polyhaven.com/a/{source}', author=author, sourceMesh=mesh_name,
                sourceGltfSha256=hashlib.sha256(input_path.read_bytes()).hexdigest(), triangles=triangle_count(obj.data),
                materials=len(obj.data.materials), textureEdge=edge)


if __name__ == '__main__':
    source_dir, output_dir = map(Path, sys.argv[sys.argv.index('--') + 1:])
    output_dir.mkdir(parents=True, exist_ok=True)
    manifest = dict(license='CC0-1.0', licenseUrl='https://polyhaven.com/license',
                    models=[prepare(name, recipe, source_dir, output_dir) for name, recipe in ASSETS.items()])
    (output_dir / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
