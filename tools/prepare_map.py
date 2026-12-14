"""Rebuild the bundled, offline country lookup and map. See docs/map.md."""

import argparse
import hashlib
import json
from collections import defaultdict
from pathlib import Path

import pycountry
import shapely
from shapely.geometry import shape

ROOT = Path(__file__).resolve().parents[1]
SOURCE_SHA256 = "3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb"

# Natural Earth's 50m countries layer groups some territories under a parent.
# These label points come from its 10m map units layer (Midway for UM).
TERRITORIES = {
    "BQ": ("North America", -63.1334, 17.5438),
    "BV": ("Antarctica", 3.414486, -54.415335),
    "CC": ("Asia", 96.830147, -12.159615),
    "CX": ("Asia", 105.67259, -10.490789),
    "GF": ("South America", -53.068349, 3.999223),
    "GI": ("Europe", -5.3467, 36.129426),
    "GP": ("North America", -61.433565, 16.299332),
    "MQ": ("North America", -61.055657, 14.711979),
    "RE": ("Africa", 55.535699, -21.113488),
    "SJ": ("Europe", 18.080737, 78.778287),
    "TK": ("Oceania", -172.48629, -8.561824),
    "UM": ("Oceania", -177.374953, 28.207437),
    "YT": ("Africa", 45.151319, -12.774755),
}

# Group the source's "Seven seas (open ocean)" units into continents.
REGIONS = {
    "GS": "South America",
    "HM": "Antarctica",
    "IO": "Asia",
    "MU": "Africa",
    "MV": "Asia",
    "SC": "Africa",
    "SH": "Africa",
    "TF": "Antarctica",
}
NAMES = {
    "BQ": "Caribbean Netherlands",
    "BS": "Bahamas",
    "CC": "Cocos Islands",
    "CD": "DR Congo",
    "CN": "China",
    "CZ": "Czechia",
    "FM": "Micronesia",
    "TL": "Timor-Leste",
    "TR": "Türkiye",
    "UM": "US Minor Outlying Islands",
    "US": "United States",
    "VI": "US Virgin Islands",
}
EXTRA_ALIASES = {
    "AE": ["UAE"],
    "CD": ["DRC", "Congo-Kinshasa"],
    "CG": ["Congo-Brazzaville"],
    "GB": ["UK", "Great Britain", "England", "Wales", "Scotland", "Northern Ireland"],
    "MM": ["Burma"],
    "SZ": ["Swaziland"],
    "XK": ["XKX"],
}


def project(lon, lat):
    return round((lon + 180) * 3, 2), round((85 - lat) * 3, 2)


def polygon_code(props, polygon):
    """Separate the ISO territories bundled in multipart geometries."""
    code = props["ISO_A2_EH"]
    lon, lat = polygon.centroid.coords[0]
    if props["ADM0_A3"] == "IOA":
        return "CC" if lon < 100 else "CX"
    if code == "FR":
        if lon > 40:
            return "RE" if lon > 50 else "YT"
        if lon < -50:
            if lat < 10:
                return "GF"
            return "MQ" if lat < 15 else "GP"
    if code == "NO" and (lat > 73 or lon < 0):
        return "SJ"
    if code == "NL" and lon < 0:
        return "BQ"
    if code == "-99":
        return {"SOL": "SO", "CYN": "CY", "KAS": None}[props["ADM0_A3"]]
    return code


def svg_path(polygons):
    parts = []
    for polygon in polygons:
        for ring in [polygon.exterior, *polygon.interiors]:
            # M implies L for subsequent pairs. Z closes the ring.
            points = [project(*xy) for xy in ring.coords[:-1]]
            if len(set(points)) >= 3:
                parts.append("M" + " ".join(f"{x:g},{y:g}" for x, y in points) + "Z")
    return "".join(parts)


def build(features):
    countries, labels = {}, {}
    parts = defaultdict(list)
    geometries = [shape(f["geometry"]) for f in features]
    if not shapely.coverage_is_valid(geometries):
        raise ValueError("Expected a map with shared borders and no overlaps.")
    simplified = shapely.coverage_simplify(geometries, tolerance=0.12)

    for feature, geometry in zip(features, simplified, strict=True):
        props = feature["properties"]
        code = props["ISO_A2_EH"]
        if code != "AQ":
            for polygon in shapely.get_parts(geometry):
                target = polygon_code(props, polygon)
                if target and polygon.bounds[3] >= -58:
                    parts[target].append(polygon)

        if code == "-99" or props["ADM0_A3"] in {"IOA", "ATC"}:
            continue
        countries[code] = props
        labels[code] = (REGIONS.get(code, props["CONTINENT"]), props["LABEL_X"], props["LABEL_Y"])

    labels.update(TERRITORIES)
    iso = {country.alpha_2: country for country in pycountry.countries}
    if labels.keys() != iso.keys() | {"XK"}:
        raise ValueError("Unexpected country coverage.")

    lookup, world = {}, {}
    for code, (region, lon, lat) in sorted(labels.items()):
        props = countries.get(code, {})
        country = iso.get(code)
        name = NAMES.get(code) or props.get("NAME_EN") or country.name
        aliases = {props.get(key) for key in ("NAME_EN", "NAME_LONG", "FORMAL_EN")}
        if country:
            aliases.update([country.alpha_3, country.name, getattr(country, "official_name", None)])
        aliases.update(EXTRA_ALIASES.get(code, []))
        lookup[code] = {"name": name, "region": region, "aliases": sorted(aliases - {name, None})}
        world[code] = {"d": svg_path(parts[code])}
        if code != "AQ":
            x, y = project(lon, lat)
            if not (0 <= x <= 1080 and 0 <= y <= 429):
                raise ValueError(f"Marker outside viewBox for {code}.")
            world[code].update(x=x, y=y)
    return lookup, world


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("geojson", type=Path, help="Natural Earth 50m countries GeoJSON")
    raw = parser.parse_args().geojson.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCE_SHA256:
        raise ValueError(
            "Unexpected input. Download the pinned Natural Earth source in docs/map.md."
        )
    lookup, world = build(json.loads(raw)["features"])
    metadata = json.dumps(lookup, ensure_ascii=False, indent=2)
    geometry = json.dumps(world, separators=(",", ":"))
    (ROOT / "dashboard/countries.json").write_text(metadata + "\n", encoding="utf-8", newline="\n")
    (ROOT / "public/assets/world.js").write_text(
        f"window.WORLD = {geometry};\n", encoding="utf-8", newline="\n"
    )


if __name__ == "__main__":
    main()
