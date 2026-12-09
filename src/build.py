import base64
import json
import re
from pathlib import Path

from mission_content import load_missions

src = Path(__file__).resolve().parent
root = src.parent
fleet_dir = root / 'fleet'


def rnd(value):
    if isinstance(value, float):
        return round(value, 3)
    if isinstance(value, list):
        return [rnd(item) for item in value]
    if isinstance(value, dict):
        return {key: rnd(item) for key, item in value.items()}
    return value


def load_city():
    city = json.loads((src / 'city_layout.json').read_text(encoding='utf-8'))
    bounds = city['bounds']
    low, high = bounds['min'], bounds['max']
    if low != -120 or high < 120 or (high - low) % 48 != 0:
        raise ValueError('World bounds must preserve Tipton and align with the 48 m terrain tiles')
    for district in city['districts']:
        name = district['name']
        for label, x0, z0, x1, z1 in district['roads']:
            if not (low < x0 <= x1 < high and low < z0 <= z1 < high
                    and ((x0 == x1) != (z0 == z1)) and x1 - x0 + z1 - z0 >= 20):
                raise ValueError(f'{name}: road {label!r} needs two ordered endpoints on one axis')
        for lot in district['lots']:
            if not (low < lot['x'] - lot['w'] / 2 < lot['x'] + lot['w'] / 2 < high
                    and low < lot['z'] - lot['d'] / 2 < lot['z'] + lot['d'] / 2 < high):
                raise ValueError(f'{name}: {lot["kind"]} lot must fit inside the world')
    return city


try:
    city = load_city()
except (ValueError, KeyError, TypeError) as exc:
    raise SystemExit(f'City layout error: {exc}') from exc
game = (src / 'game.part').read_text(encoding='utf-8')
game = game.replace('__CITY_LAYOUT__', json.dumps(city, separators=(',', ':')).replace('<', '\\u003c'))
for token, filename in [('__PHYSICS__', 'physics.js'), ('__TOWN__', 'town.js'), ('__WARDROBE__', 'wardrobe.js'), ('__RECOVERY__', 'recovery.js'), ('__CAREER__', 'career.js'), ('__CAREER_CATALOG__', 'career_catalog.js'), ('__CITY_RESPONSE__', 'city_response.js'), ('__DISTRICT__', 'district.js'), ('__MISSIONS__', 'missions.js'), ('__MISSION_CATALOG__', 'mission_catalog.js'), ('__CREWS__', 'crews.js'), ('__STREET_MARKET__', 'street_market.js'), ('__SAFEHOUSE__', 'safehouse.js'), ('__MAP_VIEW__', 'map_view.js'), ('__EXPANSION__', 'expansion.js')]:
    module = (src / filename).read_text(encoding='utf-8')
    game = game.replace(token, re.sub(r'^export ', '', module, flags=re.M))

fleet = json.loads((fleet_dir / 'fleet.json').read_text(encoding='utf-8'))
try:
    missions = load_missions(
        root / 'missions', {item['id'] for item in fleet},
        (src / 'career_catalog.js').read_text(encoding='utf-8'),
        (src / 'wardrobe.js').read_text(encoding='utf-8'),
        (src / 'crews.js').read_text(encoding='utf-8'),
        city['bounds'],
    )
except ValueError as exc:
    raise SystemExit(f'Mission definition error: {exc}') from exc
game = game.replace('__MISSION_DATA__', json.dumps(missions, separators=(',', ':')).replace('<', '\\u003c'))
game = game.replace('__FLEET__', json.dumps(rnd(fleet), separators=(',', ':')))
game = game.replace('__GLB__', base64.b64encode((fleet_dir / 'fleet.glb').read_bytes()).decode('ascii'))
head = (src / 'head.part').read_text(encoding='utf-8')
(root / 'index.html').write_text(head + game, encoding='utf-8')
