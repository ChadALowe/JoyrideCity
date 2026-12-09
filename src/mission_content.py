"""Load and validate declarative missions for the standalone HTML build."""
import json
import math
import re


def unique_fields(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f'duplicate JSON field {key!r}')
        result[key] = value
    return result


def load_missions(directory, fleet_ids, career_source, wardrobe_source, crew_source, bounds):
    venue_source = career_source.split('const VENUES=')[1].split('const TRIALS=')[0]
    venues = set(re.findall(r"\bid:'([^']+)'", venue_source))
    route_source = career_source.split('const CAREER_ROUTES = [')[1].split('CAREER_ROUTES.push')[0]
    crew_list = crew_source.split('const CREWS=[')[1].split('const GEAR=')[0]
    contacts = venues | set(re.findall(r"\bid:'([^']+)'", crew_list))
    routes = set(re.findall(r"\bid:'([^']+)'", route_source))
    clothing = set(re.findall(r"\bid:'([^']+)'", wardrobe_source))
    calls = {'breakdown'}
    mission_ids = set()
    result = []

    for path in sorted(directory.glob('*.json')):
        def check(ok, message):
            if not ok:
                raise ValueError(f'{path.name}: {message}')

        def label(value):
            return isinstance(value, str) and bool(value.strip())

        def identifier(value):
            return label(value) and bool(re.fullmatch(r'[a-z][a-z0-9-]*', value))

        def number(value):
            return type(value) in (int, float) and math.isfinite(value)

        def reserve(value, seen, kind):
            check(identifier(value), f'invalid {kind} ID {value!r}')
            check(value not in seen, f'duplicate {kind} ID {value!r}')
            seen.add(value)

        try:
            m = json.loads(path.read_text(encoding='utf-8'), object_pairs_hook=unique_fields)
        except ValueError as exc:
            raise ValueError(f'{path.name}: {exc}') from exc
        check(isinstance(m, dict), 'mission must be an object')
        reserve(m.get('id'), mission_ids, 'mission')
        check(label(m.get('title')), 'missing title')
        check(m.get('time') in (None, 'evening'), 'unknown time setting')
        check(type(m.get('repeatable', False)) is bool, 'repeatable must be true or false')
        offer = m.get('offer')
        check(isinstance(offer, dict), 'missing offer')
        check(label(offer.get('at')) and offer['at'] in contacts | {'dispatch'}, f'unknown offer location {offer.get("at")!r}')
        check(label(offer.get('button')), 'missing offer button')
        check(offer.get('after') in (None, 'recovery', 'delivery', 'taxi', 'chapter'), 'unknown unlock stage')
        if offer['at'] != 'dispatch':
            check(label(offer.get('text')), 'venue offers need dialogue text')
        locations = m.get('locations', {})
        check(isinstance(locations, dict), 'locations must be an object')
        for key, pos in locations.items():
            check(identifier(key), f'invalid location ID {key!r}')
            check(isinstance(pos, list) and len(pos) == 2 and all(number(n) and bounds["min"] < n < bounds["max"] for n in pos),
                  f'{key}: expected [x, z] inside the town')
        steps = m.get('steps')
        check(isinstance(steps, dict) and bool(steps), 'steps must be a nonempty object')
        check(label(m.get('start')) and m['start'] in steps, f'unknown start step {m.get("start")!r}')
        graph = {}
        for sid, step in steps.items():
            check(identifier(sid) and isinstance(step, dict), f'invalid step {sid!r}')
            kind = step.get('type')
            check(kind in ('ride', 'haul', 'recover', 'drive', 'talk', 'choice'), f'{sid}: unsupported type {kind!r}')
            check(type(step.get('pay', 0)) is int and step.get('pay', 0) >= 0, f'{sid}: pay must be a nonnegative integer')
            if kind == 'choice':
                check('pay' not in step, f'{sid}: place the reward on a step after the choice')
            for edge in ('next', 'cancel'):
                if edge in step:
                    check(label(step[edge]) and step[edge] in steps, f'{sid}: unknown {edge} step {step[edge]!r}')
            graph[sid] = [step['next']] if 'next' in step else []
            if kind in ('ride', 'haul'):
                reserve(step.get('route'), routes, 'ride route')
                check(step.get('spawn') in ('depot', 'pickup', 'offer'), f'{sid}: invalid cab spawn')
                check(step['spawn'] != 'offer' or offer['at'] in venues, f'{sid}: offer spawn requires a venue')
                for key in ('pickup', 'drop'):
                    check(label(step.get(key)) and step[key] in locations, f'{sid}: unknown {key} location {step.get(key)!r}')
                if kind == 'haul':
                    check(step.get('vehicle', 'transit') in fleet_ids, f'{sid}: unknown haul vehicle')
                passenger = step.get('passenger', {})
                check(isinstance(passenger, dict), f'{sid}: passenger must be an object')
                for key in ('top', 'shoes'):
                    if key in passenger:
                        check(label(passenger[key]) and passenger[key] in clothing, f'{sid}: unknown clothing {passenger[key]!r}')
                check(passenger.get('prop') in (None, 'guitar'), f'{sid}: unknown passenger prop')
                if 'vehicle' in passenger:
                    check(label(passenger['vehicle']) and passenger['vehicle'] in fleet_ids, f'{sid}: unknown passenger vehicle')
                check(type(passenger.get('variant', 0)) is int and 0 <= passenger.get('variant', 0) < 4,
                      f'{sid}: invalid passenger paint variant')
            if kind in ('drive', 'recover', 'talk'):
                allowed = contacts if kind == 'talk' else locations
                check(label(step.get('at')) and step['at'] in allowed, f'{sid}: unknown location {step.get("at")!r}')
            if kind == 'drive' and 'vehicle' in step:
                check(label(step['vehicle']) and step['vehicle'] in fleet_ids, f'{sid}: unknown delivery vehicle')
            if kind == 'recover':
                reserve(step.get('call'), calls, 'recovery call')
                check(label(step.get('car')) and step['car'] in fleet_ids, f'{sid}: unknown recovery vehicle')
                check(number(step.get('heading')), f'{sid}: recovery heading must be a number')
                check(type(step.get('variant')) is int and 0 <= step['variant'] < 4, f'{sid}: invalid paint variant')
            if kind in ('talk', 'drive', 'choice'):
                check(label(step.get('button')) and label(step.get('text')), f'{sid}: needs text and a button')
            if kind != 'recover':
                check(label(step.get('title')), f'{sid}: missing step title')
            if kind == 'choice':
                options = step.get('options')
                check(isinstance(options, list) and len(options) >= 2, f'{sid}: needs at least two options')
                ids = set()
                graph[sid] = []
                for option in options:
                    check(isinstance(option, dict), f'{sid}: invalid option')
                    reserve(option.get('id'), ids, 'choice option')
                    check(all(label(option.get(key)) for key in ('title', 'text', 'button')), f'{sid}: option needs title, text and a button')
                    check(label(option.get('next')) and option['next'] in steps, f'{sid}: unknown branch {option.get("next")!r}')
                    graph[sid].append(option['next'])
            if kind == 'talk':
                check(label(step.get('speaker')), f'{sid}: missing speaker')
                if 'dialogue' in step:
                    d = step['dialogue']
                    check(isinstance(d, dict) and label(d.get('choice')) and d['choice'] in steps, f'{sid}: unknown dialogue choice')
                    choice = steps[d['choice']]
                    check(isinstance(choice, dict) and choice.get('type') == 'choice' and isinstance(choice.get('options'), list),
                          f'{sid}: dialogue must refer to a choice step')
                    lines = d.get('lines')
                    check(isinstance(lines, dict) and all(label(v) for v in lines.values()) and
                          set(lines) == {o.get('id') for o in choice['options'] if isinstance(o, dict) and label(o.get('id'))},
                          f'{sid}: supply a line for each option in {d["choice"]!r}')

        visited, stack = set(), set()

        def visit(sid):
            check(sid not in stack, f'cycle at {sid!r}; repeat the mission with repeatable: true')
            if sid in visited:
                return
            stack.add(sid)
            for nxt in graph[sid]:
                visit(nxt)
            stack.remove(sid)
            visited.add(sid)

        visit(m['start'])
        check(set(steps) == visited, f'unreachable steps: {", ".join(sorted(set(steps) - visited))}')
        result.append(m)
    lookup = {mission['id']: mission for mission in result}
    deps = {}
    for mission in result:
        requires = mission['offer'].get('requires')
        if requires is None:
            continue
        if not isinstance(requires, dict) or not isinstance(requires.get('mission'), str):
            raise ValueError(f'{mission["id"]}: requires a mission ID')
        prior = lookup.get(requires['mission'])
        if not prior or prior.get('repeatable'):
            raise ValueError(f'{mission["id"]}: unknown story prerequisite {requires}')
        if 'choice' in requires or 'option' in requires:
            choice_id, option_id = requires.get('choice'), requires.get('option')
            choice = prior['steps'].get(choice_id) if isinstance(choice_id, str) else None
            if not choice or choice.get('type') != 'choice' or not any(
                option['id'] == option_id for option in choice['options']
            ):
                raise ValueError(f'{mission["id"]}: unknown prerequisite outcome {requires}')
        intro = mission['offer'].get('introduction')
        if intro is not None:
            choice_id = intro.get('choice') if isinstance(intro, dict) else None
            choice = prior['steps'].get(choice_id) if isinstance(choice_id, str) else None
            lines = intro.get('lines') if choice else None
            if (not choice or choice.get('type') != 'choice' or intro.get('mission') != prior['id']
                    or not isinstance(lines, dict) or set(lines) != {o['id'] for o in choice['options']}
                    or any(not isinstance(line, str) or not line.strip() for line in lines.values())):
                raise ValueError(f'{mission["id"]}: introduction needs one line for every prerequisite choice')
        deps[mission['id']] = prior['id']
    for mission_id in deps:
        seen, current = set(), mission_id
        while current in deps:
            if current in seen:
                raise ValueError(f'{mission_id}: circular mission prerequisite')
            seen.add(current)
            current = deps[current]
    return result
