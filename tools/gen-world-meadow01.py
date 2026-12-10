"""One-time deterministic generator for data/worlds/meadow_01.json.
The JSON is the source of truth; rerun only to regenerate the base layout.
Usage: python -I tools/gen-world-meadow01.py"""
import json, math, random, pathlib
random.seed(1)
B = dict(minX=-30, minY=-20, maxX=62, maxY=20)
zones = [
  dict(id="forest_north", type="forest", shape=dict(kind="rect", x=0, y=15, w=60, h=10),
       habitat=dict(food=0.4, water=0.1, shelter=0.9, vegetation=0.9, safety=0.8)),
  dict(id="forest_west", type="forest", shape=dict(kind="rect", x=-25, y=0, w=10, h=40),
       habitat=dict(food=0.4, water=0.1, shelter=0.9, vegetation=0.9, safety=0.8)),
  dict(id="pond", type="water", blocksPlayer=True, shape=dict(kind="circle", x=14, y=-8, r=5),
       habitat=dict(food=0.1, water=1.0, shelter=0.1, vegetation=0.3, safety=0.4)),
  dict(id="forest_east", type="forest", shape=dict(kind="rect", x=47, y=13, w=30, h=14),
       habitat=dict(food=0.5, water=0.1, shelter=0.95, vegetation=0.95, safety=0.85)),
  dict(id="reed_pond", type="water", blocksPlayer=True, shape=dict(kind="circle", x=46, y=-9, r=6),
       habitat=dict(food=0.3, water=1.0, shelter=0.3, vegetation=0.6, safety=0.5)),
  dict(id="path_east", type="path", shape=dict(kind="rect", x=36, y=0, w=26, h=2.2, rot=-0.05)),
  dict(id="reed_bed", type="degraded", shape=dict(kind="circle", x=55, y=-1, r=4),
       habitat=dict(food=0.1, water=0.4, shelter=0.05, vegetation=0.1, safety=0.5),
       restoration=dict(item="seeds", steps=3, spacing=2.0, growSeconds=25, onComplete=dict(addFlowers=3),
                        restoredHabitat=dict(food=0.8, water=0.9, shelter=0.6, vegetation=0.95, safety=0.7))),
  dict(id="path_main", type="path", shape=dict(kind="rect", x=0, y=-2, w=44, h=2.2, rot=0.12)),
  dict(id="path_branch", type="path", shape=dict(kind="rect", x=-6, y=7, w=2.2, h=16)),
  dict(id="degraded_patch", type="degraded", shape=dict(kind="circle", x=-4, y=-12, r=5),
       habitat=dict(food=0.1, water=0.1, shelter=0.05, vegetation=0.1, safety=0.5),
       restoration=dict(item="seeds", steps=4, spacing=2.0, growSeconds=25, onComplete=dict(addFlowers=4),
                        restoredHabitat=dict(food=0.9, water=0.3, shelter=0.5, vegetation=0.95, safety=0.65))),
]
def in_zone(x, y, t):
  for z in zones:
    if z["type"] != t: continue
    s = z["shape"]
    if s["kind"] == "circle" and math.hypot(x - s["x"], y - s["y"]) < s["r"] + 1.5: return True
    if s["kind"] == "rect" and abs(x - s["x"]) < s["w"]/2 + 1 and abs(y - s["y"]) < s["h"]/2 + 1: return True
  return False
objs = [dict(type="landmark_oak", x=2, y=4, r=1.6, blocks=True)]
KEEP_CLEAR = [(40,-4),(51,-4),(42,-15),(53,-10),(40,10),(52,12),(56,15),(38,-14),(40,6),(58,8),(46,-1.5)]  # east spawns/resources/sites
def free(x, y, r):
  if x > 31 and any(math.hypot(x-px, y-py) < r + 1.5 for px, py in KEEP_CLEAR): return False
  if any(math.hypot(x-o["x"], y-o["y"]) < r + o["r"] + 0.6 for o in objs): return False
  return not (in_zone(x, y, "water") or in_zone(x, y, "path") or in_zone(x, y, "degraded"))
def scatter(t, n, area, rr, blocks):
  placed, tries = 0, 0
  while placed < n and tries < 2000:
    tries += 1
    x = random.uniform(area[0], area[2]); y = random.uniform(area[1], area[3]); r = random.uniform(*rr)
    if free(x, y, r):
      o = dict(type=t, x=round(x, 2), y=round(y, 2), r=round(r, 2))
      if blocks: o["blocks"] = True
      objs.append(o); placed += 1
scatter("tree", 26, (-29, 10.5, 29, 19.5), (0.6, 1.0), True)
scatter("tree", 18, (-29.5, -19.5, -20.5, 10), (0.6, 1.0), True)
scatter("tree", 6, (-18, -18, 28, 9), (0.6, 0.9), True)
scatter("rock", 5, (-18, -18, 28, 9), (0.5, 1.0), True)
objs.append(dict(type="rock", x=20, y=-3, r=1.3, blocks=True))
scatter("tree", 22, (33, 7, 61, 19.5), (0.6, 1.0), True)
scatter("tree", 4, (32, -18, 61, 5), (0.6, 0.9), True)
scatter("bush", 8, (32, -18, 61, 6), (0.6, 1.0), False)
scatter("flowers", 5, (32, -18, 61, 6), (0.8, 1.2), False)
scatter("bush", 14, (-20, -18, 28, 10), (0.6, 1.0), False)
scatter("flowers", 12, (-18, -18, 28, 9), (0.8, 1.4), False)
objs.append(dict(type="log", x=-12, y=3, r=0.9))
def place(t, x, y, r):
  for k in range(40):  # nudge outward until free
    a = k * 2.4; d = 0.6 * k ** 0.5
    px, py = round(x + d * math.cos(a), 2), round(y + d * math.sin(a), 2)
    if free(px, py, r): objs.append(dict(type=t, x=px, y=py, r=r, blocks=True)); return
place("chest", 4.5, 6.5, 0.6)
# Lava ore model saved for later (assets_source/models/props/lava_ore.glb); not placed.
defaults = dict(
  meadow=dict(food=0.7, water=0.3, shelter=0.3, vegetation=0.7, safety=0.6),
  forest=dict(food=0.4, water=0.1, shelter=0.9, vegetation=0.9, safety=0.8),
  water=dict(food=0.1, water=1.0, shelter=0.1, vegetation=0.3, safety=0.4),
  path=dict(food=0.1, water=0.2, shelter=0.05, vegetation=0.1, safety=0.3),
  degraded=dict(food=0.1, water=0.1, shelter=0.05, vegetation=0.1, safety=0.5))
world = dict(schemaVersion=1, id="meadow_01", displayName="Forest Meadow", bounds=B, baseZone="meadow", zoneDefaults=defaults,
  population=dict(checkSeconds=45, species=dict(rabbit=dict(min=2, max=8, birthChance=0.5), deer=dict(min=2, max=5, birthChance=0.35), fox=dict(min=1, max=2, birthChance=0.25), butterfly=dict(min=3, max=8, birthChance=0.5), frog=dict(min=2, max=8, birthChance=0.5), squirrel=dict(min=2, max=6, birthChance=0.4), heron=dict(min=1, max=2, birthChance=0.2), owl=dict(min=1, max=2, birthChance=0.2))),
  camp=dict(workbench=[-8, -18], anvil=[-5.6, -17.8], target=[-14, -18]),
  companion=dict(id="crythyn", name="Crythyn", followDistance=1.6, maxSpeed=6.0, senseRange=14),
  dayNight=dict(dayLengthSeconds=480, startHour=8),
  ecology=dict(grassCell=4, minFood=0.2, depletionFactor=0.6, regrowPerSecond=dict(grass=0.004, flowers=0.006, bush=0.003)),
  zones=zones, objects=objs,
  resources=[dict(id="berry_bush_1", kind="berries", x=-10, y=-4, amount=3),
             dict(id="berry_bush_2", kind="berries", x=8, y=6, amount=3),
             dict(id="seed_patch_1", kind="seeds", x=-16, y=-14, amount=4),
             dict(id="seed_patch_2", kind="seeds", x=12, y=7, amount=3),
             dict(id="sticks_1", kind="sticks", x=-17, y=4, amount=3),
             dict(id="sticks_2", kind="sticks", x=20, y=12, amount=3),
             dict(id="seed_patch_3", kind="seeds", x=38, y=-14, amount=4),
             dict(id="sticks_3", kind="sticks", x=40, y=6, amount=4),
             dict(id="berry_bush_3", kind="berries", x=58, y=8, amount=3),
             dict(id="stones_1", kind="stone", x=-12, y=-17, amount=4),
             dict(id="stones_2", kind="stone", x=19, y=-6, amount=3),
             dict(id="stones_3", kind="stone", x=36, y=-12, amount=3)],
  buildSites=[dict(id="hide_site", structure="observation_hide", x=4, y=-17, cost=dict(sticks=4), hideRadius=1.6, hideStealth=0.85),
              dict(id="pond_hide_site", structure="observation_hide", x=46, y=-1.5, cost=dict(sticks=4), hideRadius=1.6, hideStealth=0.85)],
  objectives=[
    dict(id="explore", type="discover", text="Explore: find the pond, the old oak and the damaged ground", targets=["pond", "landmark_oak", "degraded_patch"]),
    dict(id="species", type="discover_species", text="Find every species", targets=["rabbit", "deer", "fox", "butterfly"]),
    dict(id="seeds", type="collect", text="Gather seeds", item="seeds", count=4),
    dict(id="restore", type="restore", text="Plant seeds and watch the damaged ground recover", zone="degraded_patch"),
    dict(id="sticks", type="collect", text="Gather sticks", item="sticks", count=4),
    dict(id="hide", type="build", text="Build the observation hide", site="hide_site"),
    dict(id="watch", type="observe", text="Watch wildlife from the hide", site="hide_site", range=12, seconds=5),
    dict(id="explore2", type="discover", text="Follow the east path: find the reed pond and the east woods", targets=["reed_pond", "forest_east"]),
    dict(id="species2", type="discover_species", text="Find the frog, heron, squirrel and owl (owls come out at night)", targets=["frog", "heron", "squirrel", "owl"]),
    dict(id="reeds", type="restore", text="Plant seeds to bring back the reed bed", zone="reed_bed"),
    dict(id="hide2", type="build", text="Build a hide at the reed pond", site="pond_hide_site")],
  spawns=[dict(kind="player", x=0, y=-16), dict(kind="rabbit", x=6, y=-12), dict(kind="rabbit", x=-12, y=8),
          dict(kind="rabbit", x=18, y=1), dict(kind="deer", x=-13, y=9), dict(kind="deer", x=-11, y=4), dict(kind="deer", x=-15, y=2),
          dict(kind="fox", x=16, y=8), dict(kind="butterfly", x=-2, y=-6), dict(kind="butterfly", x=6, y=-2),
          dict(kind="butterfly", x=10, y=-14), dict(kind="butterfly", x=-12, y=-8),
          dict(kind="frog", x=40, y=-4), dict(kind="frog", x=51, y=-4), dict(kind="frog", x=42, y=-15),
          dict(kind="heron", x=53, y=-10), dict(kind="squirrel", x=40, y=10), dict(kind="squirrel", x=52, y=12),
          dict(kind="owl", x=56, y=15)])
p = pathlib.Path(__file__).resolve().parents[1] / "data/worlds/meadow_01.json"
p.write_text(json.dumps(world, indent=2) + "\n", encoding="utf8")
print(f"wrote {p.name}: {len(objs)} objects")
