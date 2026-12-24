"""Extract game shorelines from MLIT N03 administrative areas (2024)."""
import json
import math
import sys
from pathlib import Path
from zipfile import ZipFile

from shapely import STRtree, box, set_precision, from_geojson, get_parts, union_all
from shapely.affinity import affine_transform
from shapely.ops import polylabel

# Centre coordinates and degrees of latitude per 12,000 world units.
WINDOWS = [
    (125.23, 24.79, .40),  # Miyako
    (127.32, 26.20, .18),  # Kerama
    (129.43, 28.27, .68),  # Amami
    (130.66, 31.44, .42),  # Kagoshima Bay
    (129.82, 31.86, .48),  # Koshiki
    (130.02, 32.43, .59),  # Amakusa
    (129.26, 32.80, .65),  # Goto
    (129.565, 33.365, .13),  # Hirado
    (129.72, 33.77, .29),  # Iki
    (129.32, 34.40, .81),  # Tsushima
    (130.23, 33.76, .36),  # Genkai
    (130.943, 33.96, .085),  # Kanmon
    (131.42, 33.86, .41),  # Suo
    (131.61, 33.30, .195),  # Beppu
    (132.09, 33.08, .39),  # Bungo
    (132.54, 33.79, .39),  # Iyo
    (132.40, 34.27, .235),  # Hiroshima
    (133.10, 34.21, .29),  # Shimanami
    (133.86, 34.42, .275),  # Bisan
    (134.64, 34.245, .135),  # Naruto
    (134.96, 33.99, .38),  # Kii
    (135.17, 34.51, .34),  # Osaka
    (136.27, 33.98, .39),  # Kumano
    (136.73, 34.68, .42),  # Ise
    (137.11, 34.76, .235),  # Mikawa
    (138.54, 34.92, .365),  # Suruga
    (139.36, 34.74, .32),  # Izu Oshima
    (139.33, 35.16, .30),  # Sagami
    (139.73, 35.205, .205),  # Uraga
    (139.88, 35.49, .26),  # Tokyo
]


# Fictional runway centres on land. Orient the runway along the island.
AIRFIELDS = [
    (10200, 9000, False), (9500, 8300, True), (7600, 7400, False),
    (10400, 6800, False), (15300, 3900, True), (9400, 8100, False),
    (14700, 5400, True), (9100, 8500, True), (8000, 7900, True),
    (8200, 6700, True),
    (7600, 13300, True),
    (8000, 6800, True),
    (9200, 2600, False),
    (9500, 10800, False),
    (2600, 10400, True),
    (12400, 8000, True),
    (10700, 12500, True),
    (5600, 2200, False),
    (10800, 10800, False),
    (11200, 4900, False),
    (13300, 8500, True),
    (11900, 13000, True),
    (6000, 6100, True),
    (6100, 12100, False),
    (8000, 6200, False),
    (6400, 4800, True),
    (8300, 7600, True),
    (5600, 2000, False),
    (6100, 4800, False),
    (10500, 10900, False),
]


def coastlines(land, stage, lon, lat, span):
    scale = 12000 / span
    east = scale * math.cos(math.radians(lat))
    window = box(lon - 8000 / east, lat - 8000 / scale, lon + 8000 / east, lat + 8000 / scale)
    polygons = [p.intersection(window) for p in land.geometries.take(land.query(window))]
    local = affine_transform(union_all(polygons), [
        east, 0, 0, -scale, 8000 - lon * east, 8000 + lat * scale,
    ])
    x, y, ns = AIRFIELDS[stage - 1]
    # Only reclaim the runway apron where it overhangs a narrow shore.
    pad = union_all([box(-1590, -90, 1590, 90), box(-1230, 0, 1230, 190),
                     box(-420, 0, 420, 390)])
    pad = affine_transform(pad, [0, 1, 1, 0, x, y] if ns else [1, 0, 0, 1, x, y])
    local = set_precision(local.simplify(32).union(pad), 1)
    clearance = pad.buffer(150)
    result = []
    for coast in sorted(get_parts(local), key=lambda p: -p.area):
        if coast.area < 35000:
            continue
        sites = get_parts(coast.difference(clearance))
        site = polylabel(max(sites, key=lambda p: p.area), tolerance=15)
        result.append({
            'x': round(site.x), 'y': round(site.y),
            'outline': [[round(x), round(y)] for x, y in list(coast.exterior.coords)[:-1]],
        })
    return {"strip": {"x": x, "y": y, "ns": ns}, "shores": result}


def main():
    source = Path(sys.argv[1])
    land = []
    for code in (12, 13, 14, 22, 23, 24, 27, 28, 30, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 46, 47):
        name = f'N03-20240101_{code}'
        with ZipFile(source / f'{name}_GML.zip') as archive:
            features = from_geojson(archive.read(name + '.geojson'))
        land.extend(get_parts(get_parts(features)))
    land = STRtree(land)
    maps = [coastlines(land, stage, *window) for stage, window in enumerate(WINDOWS, 1)]
    output = Path(__file__).resolve().parents[1] / 'src/game/data/campaign-coasts.json'
    output.write_text('[\n' + ',\n'.join(json.dumps(m, separators=(',', ':')) for m in maps) + '\n]\n',
                      encoding='utf-8')


if __name__ == '__main__':
    main()
