# Offline map

The dashboard ships its own map. Browsers draw the bundled SVG paths without sending ticket data to a geocoder or tile service. Refreshing ticket sales does not require rebuilding the map.

## How to read it

Each marker sits near the country's map label. It represents a count for that country, with no information about individual addresses or cities. The equirectangular projection stretches areas near the poles. Use counts to compare countries.

The country lookup covers all 249 ISO 3166-1 codes plus XK for Kosovo. The map spans 180° west to 180° east and 58° south to 85° north. Antarctica remains in the lookup but falls outside the map. Bouvet Island, Gibraltar, Tokelau and the US Minor Outlying Islands have marker positions only. Midway Atoll represents the last group.

Regions generally follow Natural Earth's continents. The script assigns ocean territories to a continent for this dashboard. It splits certain overseas territories from parent geometries, including French Guiana from France. The map is designed for event summaries.

## Rebuild only after a geography change

The following PowerShell commands use a temporary environment. Run them from the repository root with Python 3.11 or later.

```powershell
$mapDir = Join-Path $env:TEMP 'was-map-build'
python -m venv $mapDir
$python = Join-Path $mapDir 'Scripts/python.exe'
& $python -m pip install shapely==2.2.0 pycountry==26.2.16
$source = Join-Path $mapDir 'countries.geojson'
Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_50m_admin_0_countries.geojson' -OutFile $source
& $python tools/prepare_map.py $source
```

The script checks the input digest, simplifies shared borders together with [Shapely](https://shapely.readthedocs.io/en/stable/reference/shapely.coverage_simplify.html), and writes `dashboard/countries.json` and `public/assets/world.js`. The SVG viewBox is `0 0 1080 429`. Review both files together when changing sources.

## Sources

The [country polygons and labels](https://github.com/nvkelso/natural-earth-vector/blob/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_50m_admin_0_countries.geojson) and additional [territory label points](https://github.com/nvkelso/natural-earth-vector/blob/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_10m_admin_0_map_units.geojson) come from [Natural Earth's public domain data](https://www.naturalearthdata.com/about/terms-of-use/). [pycountry](https://github.com/pycountry/pycountry) supplies ISO codes and alternative names.
