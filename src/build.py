import base64
import json
import re
from pathlib import Path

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


game = (src / 'game.part').read_text(encoding='utf-8')
for token, filename in [('__PHYSICS__', 'physics.js'), ('__TOWN__', 'town.js'), ('__WARDROBE__', 'wardrobe.js'), ('__RECOVERY__', 'recovery.js'), ('__CAREER__', 'career.js'), ('__CAREER_CATALOG__', 'career_catalog.js'), ('__CITY_RESPONSE__', 'city_response.js'), ('__DISTRICT__', 'district.js'), ('__AFTER_HOURS__', 'after_hours.js'), ('__CREWS__', 'crews.js')]:
    module = (src / filename).read_text(encoding='utf-8')
    game = game.replace(token, re.sub(r'^export ', '', module, flags=re.M))

fleet = json.loads((fleet_dir / 'fleet.json').read_text(encoding='utf-8'))
game = game.replace('__FLEET__', json.dumps(rnd(fleet), separators=(',', ':')))
game = game.replace('__GLB__', base64.b64encode((fleet_dir / 'fleet.glb').read_bytes()).decode('ascii'))
head = (src / 'head.part').read_text(encoding='utf-8')
(root / 'index.html').write_text(head + game, encoding='utf-8')
