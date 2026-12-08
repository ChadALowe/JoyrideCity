import base64,re,json
g=open('/home/claude/out/game.part').read()
phys=re.sub(r'^export ', '', open('/home/claude/sim/physics.js').read(), flags=re.M)
fleet=json.load(open('/home/claude/fleet/fleet.json'))
def rnd(o):
    if isinstance(o,float): return round(o,3)
    if isinstance(o,list): return [rnd(x) for x in o]
    if isinstance(o,dict): return {k:rnd(v) for k,v in o.items()}
    return o
town=re.sub(r'^export ', '', open('/home/claude/sim/town.js').read(), flags=re.M)
g=g.replace('__PHYSICS__', phys).replace('__TOWN__', town).replace('__FLEET__', json.dumps(rnd(fleet),separators=(',',':'))).replace('__GLB__', base64.b64encode(open('/home/claude/fleet/fleet.glb','rb').read()).decode())
open('/home/claude/out/index.html','w').write(open('/home/claude/out/head.part').read()+g)
s=open('/home/claude/out/index.html').read()
open('/home/claude/sim/check.mjs','w').write(s[s.index('<script type="module">')+22:s.rindex('</script>')])
