"""Bake continuously aligned terrain and its lower-resolution levels."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ASSETS = Path(__file__).resolve().parent
PAGE_WIDTH, HEIGHT = 7200, 4800
OVERLAP = 1000
TILE, GUTTER = 960, 3
LAYERS = {
    "surface": "overworld.webp",
    "cave": "limestone-cave.webp",
    "water": "reef-descent.webp",
}
MATERIALS = (
    ("detail-meadow.webp", (580, 490, 960, 850)),
    ("detail-dryland.webp", (490, 495, 870, 865)),
    ("detail-estuary.webp", (750, 80, 1130, 440)),
)


def noise(rng, spacing, width):
    """A map-sized, deterministic field with no per-tile random boundaries."""
    sample = rng.integers(37, 219, (HEIGHT // spacing + 2, width // spacing + 2), dtype=np.uint8)
    return Image.fromarray(sample).resize((width, HEIGHT), Image.Resampling.BICUBIC)


def material_fields():
    fields = []
    for name, box in MATERIALS:
        sample = Image.open(ASSETS / name).convert("L").crop(box)
        softened = sample.filter(ImageFilter.GaussianBlur(3.8))
        fields.append(np.asarray(sample, dtype=np.float32) - np.asarray(softened, dtype=np.float32))
    return fields


def mirror(indices, length):
    wrapped = indices % (length * 2 - 2)
    return np.minimum(wrapped, length * 2 - 2 - wrapped)


def joined_surface():
    """Join the two continents inside their shared ocean, before baking any zoom levels."""
    western = Image.open(ASSETS / "overworld.webp").convert("RGB").resize((PAGE_WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    eastern = Image.open(ASSETS / "farshore-continent.webp").convert("RGB").resize((PAGE_WIDTH + OVERLAP, HEIGHT), Image.Resampling.LANCZOS)
    joined = Image.new("RGB", (PAGE_WIDTH * 2, HEIGHT))
    joined.paste(western, (0, 0))
    offset = PAGE_WIDTH - OVERLAP
    transition = np.linspace(0, 1, OVERLAP, dtype=np.float32)
    transition = transition * transition * (3 - 2 * transition)
    mask = Image.new("L", eastern.size, 255)
    mask.paste(Image.fromarray(np.round(transition * 255).astype(np.uint8)[None, :]).resize((OVERLAP, HEIGHT)), (0, 0))
    joined.paste(eastern, (offset, 0), mask)
    return joined


def bake_master(source, seed, layer):
    rng = np.random.default_rng(seed)
    if layer == "surface":
        color = joined_surface()
    else:
        color = Image.open(source).convert("RGB").resize((PAGE_WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    width = color.width
    color = color.filter(ImageFilter.UnsharpMask(radius=2, percent=77, threshold=2))
    coarse = noise(rng, 24, width)
    medium = noise(rng, 8, width)
    fine = noise(rng, 3, width)
    grass_texture, rock_texture, water_texture = material_fields()
    columns = np.arange(width, dtype=np.int32)[None, :]
    # Recover fine-scale surface texture without moving traced shorelines,
    # waterways or mountain profiles from the underlying color map.
    for y in range(0, HEIGHT, 240):
        box = (0, y, width, min(y + 240, HEIGHT))
        row = np.asarray(color.crop(box), dtype=np.float32)
        red, green, blue = row[:, :, 0], row[:, :, 1], row[:, :, 2]
        water = np.clip((blue - red - 14) / 63, 0, 1)
        foliage = np.clip((green - blue - 9) / 62, 0, 1) * (1 - water)
        light = np.clip((red + green + blue) / 650, .27, .86)
        layer_a = (np.asarray(coarse.crop(box), dtype=np.float32) - 128) / 90
        layer_b = (np.asarray(medium.crop(box), dtype=np.float32) - 128) / 90
        layer_c = (np.asarray(fine.crop(box), dtype=np.float32) - 128) / 90
        grain = layer_a * (3 + foliage * 6) + layer_b * (6 + foliage * 4) + layer_c * 7
        grain *= (1 - water * .56) * light
        rows = np.arange(y, box[3], dtype=np.int32)[:, None]
        offset = np.int32(layer_a * 27 + layer_b * 5)
        for sample, weight in (
            (grass_texture, foliage * .62),
            (rock_texture, (1 - foliage) * (1 - water) * .56),
            (water_texture, water * .40),
        ):
            sampled = sample[mirror(rows + offset, sample.shape[0]),
                             mirror(columns - offset, sample.shape[1])]
            grain += sampled * weight * light
        row += grain[:, :, None]
        row[:, :, 1] += foliage * layer_b * 3
        color.paste(Image.fromarray(np.uint8(np.clip(row, 0, 255))), (0, y))
    return color


def save_webp(image, path, quality):
    temporary = path.with_suffix(".webp.tmp")
    image.save(temporary, format="WEBP", quality=quality)
    temporary.replace(path)


def save_pyramid(master, folder):
    folder.mkdir(parents=True, exist_ok=True)
    save_webp(master.resize((master.width // 5, master.height // 5), Image.Resampling.LANCZOS), folder / "overview.webp", 91)
    for z, divisor in enumerate((2, 1), start=1):
        image = master if divisor == 1 else master.resize((master.width // divisor, master.height // divisor), Image.Resampling.LANCZOS)
        for y in range(0, image.height, TILE):
            for x in range(0, image.width, TILE):
                box = (max(0, x - GUTTER), max(0, y - GUTTER),
                       min(x + TILE + GUTTER, image.width), min(y + TILE + GUTTER, image.height))
                save_webp(image.crop(box), folder / f"{z}-{x // TILE}-{y // TILE}.webp", 91)


if __name__ == "__main__":
    import sys

    maps = ASSETS / "maps"
    for n, (layer, filename) in enumerate(LAYERS.items()):
        if len(sys.argv) > 1 and layer not in sys.argv[1:]:
            continue
        master = bake_master(ASSETS / filename, 153463 + n, layer)
        save_pyramid(master, maps / layer)
        if layer == "surface":
            save_webp(master, maps / "surface-master.webp", 94)
        print(f"{layer}: {master.width} x {master.height}", flush=True)
